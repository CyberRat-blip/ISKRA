// Read an invitation before the router changes the URL. Never put keys in a link.
;(function(){
    const query = new URLSearchParams(location.search)
    let remote = query.has('tv')
    // The catalogue replaces the query while navigating. Keep the remote on
    // a reload in this tab, but clear it on a fresh visit to the ordinary site.
    try {
        if (query.has('component') && sessionStorage.getItem('iskra-tv-tab') === 'yes') remote = true
        if (remote) sessionStorage.setItem('iskra-tv-tab','yes')
        else sessionStorage.removeItem('iskra-tv-tab')
    } catch {}
    window.iskraPlatform = remote ? 'tv' : 'web'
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
