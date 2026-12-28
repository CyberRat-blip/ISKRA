// Read an invitation before the router changes the URL. Never put keys in a link.
;(function(){
    const query = new URLSearchParams(location.search)
    let remote = query.has('tv')
    // A direct TV link opened by the previous version can lose ?tv on update.
    // A fresh visit to the ordinary site still explicitly chooses web mode.
    try {
        if (!remote && query.has('component')) {
            const saved = sessionStorage.getItem('iskra-tv-tab')
            remote = saved === 'yes' || (saved === null && /Smart.?TV|Android TV|GoogleTV|AFT\w+|BRAVIA|MiTV|Tizen|web0s|webOS|NetCast|Orsay/i.test(navigator.userAgent))
        }
        sessionStorage.setItem('iskra-tv-tab', remote ? 'yes' : 'no')
    } catch {}
    window.iskraPlatform = remote ? 'tv' : 'web'
    window.iskraMacInstall = !remote && query.has('mac') && !location.hash
}())
window.iskraWebBuild = true
// TV mode changes the input method. It still uses the web client's sources and pairing.
window.iskraPWA = true
document.documentElement.classList.add('standalone-web')
if (/^#pair=[a-z0-9-]{8,60}$/i.test(location.hash)) {
    window.iskraInvitation = location.hash.slice(6)
    history.replaceState(null,'',location.pathname + location.search)
}
if ('serviceWorker' in navigator && isSecureContext) {
    window.iskraWorker = navigator.serviceWorker.register('./sw.js', {scope:'./',updateViaCache:'none'})
        .then(reg => reg.active ? reg : navigator.serviceWorker.ready)
        .catch(()=>null)
}
