// Key handling is registered before Lampa. Its own screens keep their native controls.
(() => {
  const mode = window.iskraPlatform;
  if (!mode) return;
  const tv = mode === 'tv';
  if (window.iskraHome && location.hash === '#pair') {
    window.iskraHomeInvite = true;
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  const doc = document,
    $ = function (s) {
      let node = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : doc;
      return node.querySelector(s);
    };
  doc.documentElement.classList.add('portable', mode);
  // HTTP on a home network may not expose randomUUID.
  if (!crypto.randomUUID) crypto.randomUUID = () => {
    const a = crypto.getRandomValues(new Uint8Array(16));
    a[6] = 64 | a[6] & 15;
    a[8] = 128 | a[8] & 63;
    return Array.from(a, (v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0')).join('');
  };
  const active = () => doc.activeElement;
  const input = el => el === null || el === void 0 ? void 0 : el.matches('textarea,input:not([type=checkbox]):not([type=range]):not([type=radio]):not([type=button]),select');
  const root = () => $('#cinema:not([hidden])');
  const dialog = () => $('dialog[open]');
  const video = () => $('#iskraControls');
  const front = () => dialog() || video() || $('#deskMenu:not([hidden])') || root();
  const visible = el => (el === null || el === void 0 ? void 0 : el.isConnected) && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.disabled;
  function focus(el) {
    if (!visible(el)) return false;
    el.focus({
      preventScroll: true
    });
    if (!el.closest('header,.hero')) el.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant'
    });
    if (video()) video().classList.remove('quiet');
    return true;
  }
  let last = null,
    returnTo = null,
    lastPage = null,
    frame = 0;
  function candidates(scope) {
    const screen = $('.iskraView:not([hidden])', scope);
    const popup = $('.playerPopup:not([hidden])', scope);
    return [...(popup || scope).querySelectorAll('button,input,textarea,select,a[href],[tabindex="0"]')].filter(x => !x.closest('.quick,.pickTools,.arrows,.dots,.mix') && (!screen || screen.contains(x) || x.closest('header')) && visible(x));
  }
  function settle() {
    var _$;
    frame = 0;
    const scope = front();
    if (!scope) return;
    const a = active(),
      page = (_$ = $('#cinema main')) === null || _$ === void 0 ? void 0 : _$.dataset.section;
    if (scope.matches('dialog')) {
      if (!visible(a) || !scope.contains(a) || a.matches('.cancel') && last !== scope) focus(candidates(scope).find(x => !x.matches('.cancel,.danger,.negative')) || $('.cancel', scope));
    } else if (last !== null && last !== void 0 && last.matches('dialog') && visible(returnTo)) {
      focus(returnTo);
      returnTo = null;
    } else if (scope === video()) {
      if (!scope.contains(a) || !visible(a)) focus($('[data-act=play]', scope));
    } else if (scope.id === 'deskMenu') {
      if (!scope.contains(a)) focus($('button', scope));
    } else if (!visible(a) || a === doc.body || !scope.contains(a) || a.matches('nav button') && page !== lastPage) {
      const view = $('.iskraView:not([hidden])', scope);
      const start = view ? $('.actionSpace button', view) || $('.trail', view) : $('.hero .primary,main .tileOpen,main .pickCover,main .content button,main input', scope);
      if (!focus(start)) focus($('nav .active', scope));
    }
    last = scope;
    lastPage = page;
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(settle);
  };
  const remember = new Map();
  function move(key) {
    const scope = front();
    if (!scope) return false;
    const current = active();
    if (input(current) && current.dataset.editing) return false;
    if (!visible(current) || !scope.contains(current)) {
      settle();
      return true;
    }
    const horizontal = /Left|Right/.test(key),
      dir = /Left|Up/.test(key) ? -1 : 1;
    if (current.type === 'range' && horizontal) return false;
    const row = current.closest('.track');
    if (horizontal && row) {
      const tile = current.closest('.tile');
      if (tile) {
        const next = dir < 0 ? tile.previousElementSibling : tile.nextElementSibling;
        if (next) focus($('.tileOpen', next));
        return true;
      }
    }
    if (key === 'ArrowUp' && current.closest('header')) return true;
    const a = current.getBoundingClientRect(),
      ax = a.x + a.width / 2,
      ay = a.y + a.height / 2;
    let winner,
      min = Infinity;
    for (const option of candidates(scope)) {
      if (option === current) continue;
      const b = option.getBoundingClientRect(),
        dx = b.x + b.width / 2 - ax,
        dy = b.y + b.height / 2 - ay;
      if (option.closest('.track') && (b.right < 0 || b.left > innerWidth)) continue;
      if (horizontal && !!current.closest('header') !== !!option.closest('header')) continue;
      const along = dir * (horizontal ? dx : dy),
        off = Math.abs(horizontal ? dy : dx);
      if (along < 5 || horizontal && off > Math.max(30, a.height * .6)) continue;
      if (!horizontal && option.closest('.track') === row && row) continue;
      const score = along + off * 1.9;
      if (score < min) {
        min = score;
        winner = option;
      }
    }
    if (winner) focus(winner);else if (key === 'ArrowUp' && scope === root()) focus($('nav .active', scope));
    return true;
  }
  const escape = () => doc.body.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    bubbles: true,
    cancelable: true
  }));
  window.iskraBack = () => {
    const el = active();
    if (input(el) && el.dataset.editing) {
      delete el.dataset.editing;
      el.blur();
      if (tv) focus(el);
      return true;
    }
    if (dialog()) {
      dialog().close();
      return true;
    }
    if (video()) {
      var _$2;
      if ($('.playerPopup:not([hidden])', video())) escape();else (_$2 = $('[data-act=back]', video())) === null || _$2 === void 0 || _$2.click();
      return true;
    }
    const r = root();
    if (!r || $('.settings.animate,.selectbox__body.show,.modal')) {
      var _window$Lampa, _window$Lampa$back;
      (_window$Lampa = window.Lampa) === null || _window$Lampa === void 0 || (_window$Lampa = _window$Lampa.Controller) === null || _window$Lampa === void 0 || (_window$Lampa$back = _window$Lampa.back) === null || _window$Lampa$back === void 0 || _window$Lampa$back.call(_window$Lampa);
      return true;
    }
    if ($('#deskMenu:not([hidden])')) {
      arrowsMenu();
      return true;
    }
    const view = $('.iskraView:not([hidden])', r);
    if (view) {
      var _$3;
      (_$3 = $('.trail', view)) === null || _$3 === void 0 || _$3.click();
      const anchor = remember.get(view);
      remember.delete(view);
      if (tv && anchor) requestAnimationFrame(() => focus(anchor));
      return true;
    }
    if (!$('nav [data-go=home].active', r) || r.scrollTop > 10 || $('.suggest:not(:empty)', r)) {
      escape();
      schedule();
      return true;
    }
    return false;
  };
  const arrowsMenu = () => {
    var _$4;
    return (_$4 = $('#cinema [data-go=options]')) === null || _$4 === void 0 ? void 0 : _$4.click();
  };
  window.iskraRemote = action => {
    var _window$Lampa2, _$5;
    if (action === 'menu' && root()) {
      arrowsMenu();
      return;
    }
    if (!video()) return;
    const v = (_window$Lampa2 = window.Lampa) === null || _window$Lampa2 === void 0 ? void 0 : _window$Lampa2.PlayerVideo.video();
    if (action === 'pause' && v !== null && v !== void 0 && v.paused || action === 'resume' && !(v !== null && v !== void 0 && v.paused)) return;
    (_$5 = $('[data-act=' + (action === 'forward' || action === 'reverse' ? action : 'play') + ']', video())) === null || _$5 === void 0 || _$5.click();
  };
  if (!tv) {
    const narrow = matchMedia('(max-width:900px)');
    const shorten = () => {
      for (const [name, short] of Object.entries({
        browse: 'Для вас',
        media: 'Моё',
        playlists: 'Списки',
        tiers: 'Тир-лист'
      })) {
        const button = $('#cinema nav [data-go=' + name + ']');
        if (!button) continue;
        button.title || (button.title = button.textContent);
        button.textContent = narrow.matches ? short : button.title;
      }
    };
    narrow.addEventListener('change', shorten);
    window.addEventListener('load', shorten);
    document.addEventListener('iskra-ready', shorten);
    return;
  }
  doc.documentElement.classList.add('keysOnly');
  doc.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(records => {
      if (records.some(m => m.addedNodes.length || m.removedNodes.length || m.type === 'attributes')) schedule();
      for (const [k] of remember) if (!k.isConnected) remember.delete(k);
    }).observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'hidden']
    });
    schedule();
  });
  doc.addEventListener('click', e => {
    var _e$target$closest, _e$target;
    const target = (_e$target$closest = (_e$target = e.target).closest) === null || _e$target$closest === void 0 ? void 0 : _e$target$closest.call(_e$target, 'button');
    if (!target) return;
    const view = $('.iskraView:not([hidden])');
    if (view && !view.contains(target) && target.closest('main')) return;
    if (!e.target.closest('dialog')) returnTo = target;
    queueMicrotask(() => {
      const next = $('.iskraView:not([hidden])');
      if (next && next !== view) remember.set(next, target);
    });
  }, true);
  window.addEventListener('keydown', e => {
    var _dialog, _e$target$closest2, _e$target2, _e$target$closest2$bo;
    if (!front() || e.ctrlKey || e.altKey) return;
    if ((_dialog = dialog()) !== null && _dialog !== void 0 && _dialog.tvKey && !['Escape', 'Backspace', 'GoBack', 'BrowserBack'].includes(e.key) && ![10009, 461, 4, 27].includes(e.keyCode)) {
      dialog().tvKey(e);
      return;
    }
    if ((_e$target$closest2 = (_e$target2 = e.target).closest) !== null && _e$target$closest2 !== void 0 && (_e$target$closest2 = _e$target$closest2.call(_e$target2, '.boardPicker')) !== null && _e$target$closest2 !== void 0 && (_e$target$closest2$bo = _e$target$closest2.boardKey) !== null && _e$target$closest2$bo !== void 0 && _e$target$closest2$bo.call(_e$target$closest2, e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const mapped = {
      37: 'ArrowLeft',
      38: 'ArrowUp',
      39: 'ArrowRight',
      40: 'ArrowDown',
      13: 'Enter',
      23: 'Enter',
      10009: 'Escape',
      461: 'Escape',
      4: 'Escape'
    };
    const key = mapped[e.keyCode] || e.key || '';
    if (key.startsWith('Arrow')) {
      if (!move(key)) return;
    } else if (key === 'Enter' || key === 'Select') {
      const current = active();
      if (input(current)) {
        current.dataset.editing = 'yes';
        return;
      }
      if (!e.repeat && visible(current) && current !== doc.body) current.click();else if (!e.repeat) settle();
    } else if (key === 'Escape' || key === 'GoBack' || key === 'BrowserBack' || key === 'Backspace' && !input(active())) {
      if (!e.isTrusted && !e.keyCode && key === 'Escape') return;
      if (!e.isTrusted && e.code === 'Escape' && e.keyCode === 27) return;
      if (!window.iskraBack() && window.iskraWebBuild) return;
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
})();
