// Test cases for neo.yml: semgrep --test scripts/semgrep

async function save(client, apiUrl, update) {
    // ruleid: neo-jmap-request-outside-client
    await fetch(client.apiUrl + 'jmap.php', {method: 'POST', body: JSON.stringify([['Note/set', {update}, 'c0']])});

    // ruleid: neo-jmap-request-outside-client
    await fetch(`${apiUrl}jmap.php`, {method: 'POST'});

    const xhr = new XMLHttpRequest();
    // ruleid: neo-jmap-request-outside-client
    xhr.open('POST', apiUrl + 'jmap.php');

    // ok: neo-jmap-request-outside-client
    await client.set('Note', {update});

    // ok: neo-jmap-request-outside-client
    await fetch(client.apiUrl + 'upload.php', {method: 'POST'});
}

function toasts(component, ToastManager) {
    // ruleid: neo-toast-unknown-position
    Neo.toast({appName: component.appName, msg: 'Saved', position: 'tc'});

    // ruleid: neo-toast-unknown-position
    ToastManager.createToast({msg: 'Deleted', position: 'bc', appName: component.appName});

    // ok: neo-toast-unknown-position
    Neo.toast({appName: component.appName, msg: 'Saved', position: 'top-center'});

    // ok: neo-toast-unknown-position
    ToastManager.createToast({msg: 'Deleted', position: 'bottom-center'});
}
