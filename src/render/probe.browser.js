/* hangul-ui-lint — 렌더 측정 프로브 (브라우저에서 실행 · 판정은 render-rules.mjs 가 한다)
 *
 * window.__hangulRenderProbe.measure({ maxBlocks, maxChars, maxTargets }) →
 *   { url, title, viewport:{width,height,dpr}, doc:{scrollWidth,clientWidth}, readyState,
 *     blocks:[{ path, tag, text, ignore, rect, fontSize, lineHeight, fontWeight, color, bg, bgSource,
 *               wordBreak, whiteSpace, overflowX, textOverflow, lineClamp, lineCount,
 *               lines:[{ index, chars, text, width }], lastLineChars, brokenWords:[{word, parts}],
 *               scrollWidth, clientWidth, textTruncated }],
 *     targets:[{ path, tag, text, width, height, fontSize }],
 *     overflowers:[{ path, tag, text, left, right, width }] }
 *
 * 판정(임계값·심각도·문구)은 전부 Node 쪽 render-rules.mjs 에 있어서 브라우저 없이 단위 테스트할 수 있다.
 */
(function () {
  'use strict';

  var DEFAULTS = { maxBlocks: 400, maxChars: 1500, maxTargets: 300 };
  var TARGET_SEL = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="switch"]';
  var HANGUL = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;

  function cssPath(el) {
    if (!el || el.nodeType !== 1) return '';
    var parts = [];
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 6) {
      var tag = node.tagName.toLowerCase();
      if (node.id) { parts.unshift(tag + '#' + node.id); break; }
      var cls = (node.className && typeof node.className === 'string')
        ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
      var idx = 1;
      var sib = node;
      while ((sib = sib.previousElementSibling)) { if (sib.tagName === node.tagName) idx++; }
      parts.unshift(tag + (cls ? '.' + cls : '') + ':nth-of-type(' + idx + ')');
      node = node.parentElement;
      depth++;
    }
    return parts.join(' > ');
  }

  function isRendered(el, cs, rect) {
    if (!rect || rect.width < 1 || rect.height < 1) return false;
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (parseFloat(cs.opacity || '1') === 0) return false;
    return true;
  }

  function parseRgb(str) {
    var s = String(str || '').trim();
    var m = /^rgba?\(([^)]+)\)$/i.exec(s);
    if (!m) return null;
    var parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: parts[0] || 0, g: parts[1] || 0, b: parts[2] || 0, a: parts.length > 3 && !isNaN(parts[3]) ? parts[3] : 1 };
  }
  function over(fg, bg) {
    var a = fg.a == null ? 1 : fg.a;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1,
    };
  }
  // 실제로 보이는 배경: 조상으로 올라가며 투명 아닌 배경을 합성한다.
  function effectiveBackground(el) {
    var layers = [];
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 12) {
      var cs = getComputedStyle(node);
      var c = parseRgb(cs.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 0.999) break;
      }
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        return { color: null, source: 'image:' + cssPath(node) };
      }
      node = node.parentElement;
      depth++;
    }
    var base = { r: 255, g: 255, b: 255, a: 1 };
    for (var i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return { color: base, source: layers.length ? cssPath(el) : 'default:white' };
  }

  function ownText(el) {
    var out = '';
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3) out += n.nodeValue;
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  function visibleTextLength(el) {
    var s = String(el.innerText || '');
    return s.replace(/\s+/g, ' ').trim().length;
  }

  function textNodes(el) {
    var out = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) out.push(n);
    }
    return out;
  }

  // 문자 단위로 y좌표를 재서 줄을 묶는다 → 줄 수·줄별 글자 수·마지막 줄 글자 수
  function measureLines(nodes, maxChars) {
    var lines = [];
    var budget = maxChars;
    for (var n = 0; n < nodes.length && budget > 0; n++) {
      var node = nodes[n];
      var text = node.nodeValue;
      var range = document.createRange();
      for (var i = 0; i < text.length && budget > 0; i++) {
        var ch = text[i];
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        var rects = range.getClientRects();
        if (!rects.length) continue;
        var r = rects[0];
        var top = Math.round(r.top);
        var line = lines.length && Math.abs(lines[lines.length - 1].top - top) <= 2 ? lines[lines.length - 1] : null;
        if (!line) {
          line = { top: top, chars: 0, text: '', left: r.left, right: r.left, width: 0 };
          lines.push(line);
        }
        if (ch !== ' ' && ch !== '\n' && ch !== '\t') {
          line.chars++;
          line.text += ch;
          if (r.left < line.left) line.left = r.left;
          if (r.right > line.right) line.right = r.right;
          line.width = Math.round(line.right - line.left);
        }
        budget--;
      }
      if (/\s$/.test(text) || /\s/.test(text.slice(-1))) { /* keep trailing space out of counts */ }
    }
    return lines.map(function (l, idx) { return { index: idx, chars: l.chars, text: l.text.slice(0, 120), width: Math.round(l.width) }; });
  }

  function measureBrokenWords(nodes, maxWords) {
    var out = [];
    var budget = maxWords;
    for (var n = 0; n < nodes.length && budget > 0; n++) {
      var node = nodes[n];
      var text = node.nodeValue;
      var re = /[^\s]+/g;
      var m;
      while ((m = re.exec(text)) !== null && budget > 0) {
        var word = m[0];
        if (word.length < 2) continue;
        if (!HANGUL.test(word) && !/[A-Za-z]{4,}/.test(word)) continue;
        var range = document.createRange();
        range.setStart(node, m.index);
        range.setEnd(node, m.index + word.length);
        var rects = range.getClientRects();
        var tops = {};
        for (var i = 0; i < rects.length; i++) {
          if (rects[i].width < 0.5) continue;
          tops[Math.round(rects[i].top)] = 1;
        }
        if (Object.keys(tops).length >= 2) {
          out.push({ word: word, parts: Object.keys(tops).length });
          budget--;
        }
      }
    }
    return out;
  }

  function ignoreOf(el) {
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 6) {
      if (node.hasAttribute && node.hasAttribute('data-rule-ignore')) {
        return node.getAttribute('data-rule-ignore') || '*';
      }
      node = node.parentElement;
      depth++;
    }
    return '';
  }

  function measure(opts) {
    var o = Object.assign({}, DEFAULTS, opts || {});
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var blocks = [];
    var targets = [];
    var overflowers = [];
    var all = document.body ? document.body.querySelectorAll('*') : [];
    var seenTargets = 0;

    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var tag = el.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template') continue;
      var cs = getComputedStyle(el);
      var rect = el.getBoundingClientRect();
      if (!isRendered(el, cs, rect)) continue;

      // 가로 넘침 후보
      if ((rect.right > vw + 1 || rect.left < -1) && overflowers.length < 12) {
        overflowers.push({
          path: cssPath(el), tag: tag, text: (visibleTextLength(el) ? String(el.innerText).replace(/\s+/g, ' ').trim().slice(0, 60) : ''),
          left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width),
        });
      }

      // 터치 타깃 후보
      if (el.matches && el.matches(TARGET_SEL) && seenTargets < o.maxTargets) {
        seenTargets++;
        targets.push({
          path: cssPath(el), tag: tag,
          text: (el.getAttribute('aria-label') || String(el.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 40),
          width: Math.round(rect.width), height: Math.round(rect.height),
          fontSize: parseFloat(cs.fontSize) || 0,
        });
      }

      // 텍스트 블록 후보
      if (blocks.length >= o.maxBlocks) continue;
      var nodes = textNodes(el);
      if (!nodes.length) continue;
      var own = ownText(el);
      if (own.length < 2) continue;
      var lines = measureLines(nodes, o.maxChars);
      var bg = effectiveBackground(el);
      var color = parseRgb(cs.color);
      var lineHeightPx = cs.lineHeight === 'normal' ? (parseFloat(cs.fontSize) || 16) * 1.2 : parseFloat(cs.lineHeight);
      var clampVal = parseInt(cs.webkitLineClamp || cs.lineClamp || '0', 10) || 0;
      blocks.push({
        path: cssPath(el),
        tag: tag,
        text: own.slice(0, 200),
        ignore: ignoreOf(el),
        rect: { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
        fontSize: Math.round((parseFloat(cs.fontSize) || 0) * 100) / 100,
        lineHeight: Math.round(lineHeightPx * 100) / 100,
        fontWeight: parseInt(cs.fontWeight, 10) || 400,
        color: color ? { r: color.r, g: color.g, b: color.b } : null,
        bg: bg.color,
        bgSource: bg.source,
        wordBreak: cs.wordBreak,
        whiteSpace: cs.whiteSpace,
        overflowX: cs.overflowX,
        textOverflow: cs.textOverflow,
        lineClamp: clampVal,
        lineCount: lines.length,
        lines: lines,
        lastLineChars: lines.length ? lines[lines.length - 1].chars : 0,
        brokenWords: measureBrokenWords(nodes, 12),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        textTruncated: el.scrollWidth > el.clientWidth + 1,
      });
    }

    return {
      url: location.href,
      title: document.title,
      readyState: document.readyState,
      viewport: { width: vw, height: vh, dpr: window.devicePixelRatio || 1 },
      doc: {
        scrollWidth: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0),
        clientWidth: document.documentElement.clientWidth,
      },
      blocks: blocks,
      targets: targets,
      overflowers: overflowers,
    };
  }

  window.__hangulRenderProbe = { version: 1, measure: measure, cssPath: cssPath };
})();
