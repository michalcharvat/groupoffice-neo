# Throwaway IMAP + ManageSieve server for the neo sieve e2e specs (started by emailE2e.mjs ensureDovecot()): any login, any password
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends dovecot-imapd dovecot-managesieved dovecot-sieve && rm -rf /var/lib/apt/lists/* \
 && useradd -m -u 1000 vmail && mkdir -p /srv/mail && chown vmail:vmail /srv/mail
COPY dovecot.conf /etc/dovecot/dovecot.conf
CMD ["dovecot", "-F"]
