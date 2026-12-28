// Keep this small entry point readable even when the app bundle cannot start.
(function(){
    var tv=/(?:^|[?&])tv(?:=|&|$)/.test(location.search)
    var panel
    function showHelp(){
        if(panel||document.querySelector('#cinema .tools')||!document.body)return
        panel=document.createElement('div')
        panel.id='webLaunchHelp'
        panel.setAttribute('role','alert')
        panel.innerHTML='<div><h2>Не удалось открыть ISKRA</h2>'+
            '<p>Проверьте сеть. Если ошибка повторится, обновите браузер.</p>'+
            '<button type="button">Повторить</button>'+
            (tv?'<a href="./tv/">Другие способы запуска</a>':'')+'</div>'
        document.body.appendChild(panel)
        var retry=panel.querySelector('button'),setup=panel.querySelector('a')
        retry.onclick=function(){location.reload()}
        retry.focus()
        if(tv)window.addEventListener('keydown',function(e){
            if(!panel||!panel.parentNode)return
            if(e.keyCode===39||e.keyCode===40)setup.focus()
            else if(e.keyCode===37||e.keyCode===38)retry.focus()
            else if(e.keyCode===13||e.keyCode===23)document.activeElement.click()
            else return
            e.preventDefault()
            e.stopImmediatePropagation()
        },true)
    }
    var timer=setTimeout(showHelp,20000)
    document.addEventListener('iskra-ready',function(){
        clearTimeout(timer)
        if(panel&&panel.parentNode)panel.parentNode.removeChild(panel)
    })
    function define(object,name,fn){
        if(!object[name])Object.defineProperty(object,name,{value:fn,configurable:true,writable:true})
    }
    define(Object,'hasOwn',function(obj,key){return Object.prototype.hasOwnProperty.call(obj,key)})
    define(Array.prototype,'at',function(i){i=Math.trunc(i)||0;return this[i<0?this.length+i:i]})
    define(String.prototype,'replaceAll',function(search,replacement){
        if(search instanceof RegExp){
            if(!search.global)throw TypeError('Expected a global expression')
            return this.replace(search,replacement)
        }
        var literal=String(search).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
        return this.replace(new RegExp(literal,'g'),replacement)
    })
    if(window.AbortSignal&&window.AbortController)define(AbortSignal,'timeout',function(ms){
        var controller=new AbortController()
        setTimeout(function(){controller.abort()},ms)
        return controller.signal
    })
    if(window.Promise)define(Promise,'allSettled',function(items){
        return Promise.all(Array.from(items,function(x){
            return Promise.resolve(x).then(function(v){return {status:'fulfilled',value:v}},
                function(err){return {status:'rejected',reason:err}})
        }))
    })
}())
