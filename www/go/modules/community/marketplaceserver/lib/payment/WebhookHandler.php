<?php

namespace go\modules\community\marketplaceserver\lib\payment;

use go\core\db\DbException;
use go\modules\community\marketplaceserver\model;

/**
 * Applies a payment gateway's webhook call. Kept apart from the page method so
 * it can be tested without an HTTP request.
 */
final class WebhookHandler
{
    /**
     * Verify and apply one webhook delivery.
     *
     * @param string $gatewayId
     * @param string $payload the raw request body
     * @param callable(string): ?string $readHeader reads a request header
     * @return array{0: int, 1: array<string, mixed>} HTTP status and JSON body
     * @throws \Exception
     */
    public static function handle(string $gatewayId, string $payload, callable $readHeader): array
    {
        // Everything, the settings and the duplicate check included, is inside the
        // try: an exception that escaped would reach page.php, which answers 200,
        // and the gateway would never deliver the event again.
        $db = go()->getDbConnection();
        $recording = false;
        try {
            $settings = model\Settings::get();
            $gateway = $gatewayId !== '' ? PaymentGateways::byId($settings, $gatewayId) : null;
            if (!$gateway) {
                return self::out(['error' => 'Unknown gateway'], 404);
            }

            $signature = $readHeader($gateway->signatureHeaderName());

            $event = $gateway->parseWebhook($payload, $signature);
            if ($event === null) {
                // Signature did not verify — do NOT reveal why, grant nothing.
                return self::out(['error' => 'Invalid signature'], 400);
            }

            $eventId = $event->externalRef !== null && $event->externalRef !== '' ? $event->externalRef : null;
            if ($eventId !== null && $db->selectSingleValue('eventId')->from('marketplaceserver_payment_event')
                    ->where(['eventId' => $eventId])->single()) {
                return self::out(['received' => true, 'duplicate' => true]);
            }

            // A purchase and the refund of the same payment may arrive at the same
            // time: one at a time, so the purchase sees a refund that came first.
            // A database lock, so it also holds across web servers.
            if ($event->paymentRef) {
                $lockName = 'marketplaceserver_pay_' . sha1($event->paymentRef);
                $stmt = $db->getPDO()->prepare('SELECT GET_LOCK(?, 10)');
                $stmt->execute([$lockName]);
                if ((int) $stmt->fetchColumn() !== 1) {
                    $lockName = null;
                    throw new \Exception('Could not lock payment ' . $event->paymentRef);
                }
            }
            $db->beginTransaction();
            switch ($event->type) {
                case PaymentEvent::PURCHASE_COMPLETED:
                case PaymentEvent::SUBSCRIPTION_RENEWED:
                    if ($event->customerId && $event->productId) {
                        model\Entitlement::grantPaid(
                            $event->customerId,
                            $event->productId,
                            $event->expiresAt,
                            $event->subscriptionId,
                            $event->paymentRef
                        );
                        model\Activity::record(model\Activity::TYPE_PURCHASE, [
                            'customerId' => $event->customerId,
                            'productId' => $event->productId,
                            'amount' => $event->amount,
                            'currency' => $event->currency,
                            'ref' => $event->paymentRef ?: $event->subscriptionId,
                        ]);
                    }
                    break;
                case PaymentEvent::ACCESS_REVOKED:
                    // A subscription end revokes by subscription id; a full refund or a
                    // lost dispute on a one-off purchase revokes by its payment-intent id.
                    if ($event->paymentRef) {
                        $enrich = model\Entitlement::find()->where(['stripePaymentIntentId' => $event->paymentRef])->single();
                        model\Entitlement::revokeByPaymentRef($event->paymentRef);
                        // A lost chargeback revokes exactly like a refund, but it is not
                        // one: we did not choose to give the money back. Keep them apart
                        // in the audit trail.
                        $revokeType = $event->reason === PaymentEvent::REASON_CHARGEBACK
                            ? model\Activity::TYPE_CHARGEBACK
                            : model\Activity::TYPE_REFUND;
                        // Required: it is the only trace of a refund whose purchase
                        // event has not arrived yet (Entitlement::grantPaid()).
                        model\Activity::record($revokeType, [
                            'customerId' => $enrich ? (int) $enrich->customerId : null,
                            'productId' => $enrich ? (int) $enrich->productId : null,
                            'amount' => $event->amount,
                            'currency' => $event->currency,
                            'ref' => $event->paymentRef,
                        ], true);
                    }
                    if ($event->subscriptionId) {
                        $enrich = model\Entitlement::find()->where(['stripeSubscriptionId' => $event->subscriptionId])->single();
                        model\Entitlement::revokeBySubscription($event->subscriptionId);
                        model\Activity::record(model\Activity::TYPE_SUBSCRIPTION_CANCELED, [
                            'customerId' => $enrich ? (int) $enrich->customerId : null,
                            'productId' => $enrich ? (int) $enrich->productId : null,
                            'ref' => $event->subscriptionId,
                        ]);
                    }
                    break;
                // IGNORED → acknowledged, no action.
            }

            if ($eventId !== null) {
                // Recorded in the same transaction as its effect: either both
                // happen or the gateway's retry applies the event again.
                $recording = true;
                $db->insert('marketplaceserver_payment_event', [
                    'eventId' => $eventId,
                    'gateway' => $gatewayId,
                    'processedAt' => new \DateTime(),
                ])->execute();
            }
            $db->commit();
        } catch (\Throwable $e) {
            try {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
            } catch (\Throwable $rollbackError) {
                // the connection is gone: the 500 below must still go out
            }
            if ($recording && $e instanceof DbException && $e->isUniqueKeyException()) {
                // A concurrent delivery of the same event got there first.
                return self::out(['received' => true, 'duplicate' => true]);
            }
            \go\core\ErrorHandler::logException($e);
            return self::out(['error' => 'Processing failed'], 500);
        } finally {
            if (isset($lockName)) {
                try {
                    $db->getPDO()->prepare('SELECT RELEASE_LOCK(?)')->execute([$lockName]);   // after commit or rollback
                } catch (\Throwable $e) {
                    // the lock goes with the connection
                }
            }
        }

        return self::out(['received' => true]);
    }

    /**
     * @param array<string, mixed> $body
     * @param int $status
     * @return array{0: int, 1: array<string, mixed>}
     */
    private static function out(array $body, int $status = 200): array
    {
        return [$status, $body];
    }
}
