// Converted from yck2026.fun/yiciyuan/tuyuans/json/id/74.json (entry #553)
// Original: 禁漫天堂 🔞🈲 | https://18comic.org
// Compatibility: js-assisted
/* YckRuleEngine - bridge from reader-app comic source rules to VeneraNext ComicSource.
 * Runs inside VeneraNext QuickJS runtime (uses Network / HtmlDocument / Comic / ComicDetails).
 */
class YckRuleEngine {
  constructor(rule) {
    this.r = rule || {};
    this.base = String(this.r.bookSourceUrl || '').trim();
    this.origin = this._origin(this.base);
    this.vars = {};
    this.ua = String(this.r.httpUserAgent || '');
  }

  _origin(u) {
    try { return new URL(u).origin; } catch (e) {
      const m = String(u).match(/^(https?:\/\/[^/]+)/i);
      return m ? m[1] : '';
    }
  }

  abs(u, base) {
    u = String(u == null ? '' : u).trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (u.indexOf('//') === 0) return (this.origin.split(':')[0] || 'https') + ':' + u;
    const b = base || this.base || this.origin;
    try { return new URL(u, b).href; } catch (e) {
      if (!this.origin) return u;
      return this.origin.replace(/\/$/, '') + (u.charAt(0) === '/' ? '' : '/') + u;
    }
  }

  _defaultHeaders() {
    const h = {};
    if (this.ua) h['User-Agent'] = this.ua;
    if (this.origin) h['Referer'] = this.origin + '/';
    return h;
  }

  _eval(code, ctx) {
    const self = this;
    const c = ctx || {};
    const java = {
      put: (k, v) => { self.vars[k] = v; return v; },
      get: k => self.vars[k],
      log: (...a) => { try { console.log(...a); } catch (e) {} },
      getBookInfo: () => c.book || null,
      getChapterList: () => c.chapters || [],
      getContent: () => c.content || ''
    };
    const result = c.result;
    const baseUrl = c.baseUrl || self.base;
    const src = c.src != null ? c.src : result;
    const searchKey = c.searchKey || '';
    const searchPage = c.searchPage || c.page || 1;
    const page = c.page || searchPage;
    const chapter = c.chapter || c.item || null;
    const host = self.origin;
    const cookie = c.cookie || '';
    try {
      // Direct eval preserves the reader-rule convention: last expression is the return value.
      return eval(code);
    } catch (e) {
      // Fallback for engines without direct eval: run as function body.
      const fn = new Function('result', 'baseUrl', 'src', 'java', 'searchKey',
        'searchPage', 'page', 'chapter', 'host', 'cookie', String(code));
      return fn(result, baseUrl, src, java, searchKey, searchPage, page, chapter, host, cookie);
    }
  }

  _stripHeader(rule) {
    let s = String(rule || '');
    const re = /@[Hh]eader:\s*(\{[\s\S]*?\})(?=\s*(?:\n|$|[|@#]))|@[Hh]eader:\s*(\{[\s\S]*\})\s*$/;
    const m = s.match(re);
    if (!m) return { main: s, headers: {} };
    const body = m[1] || m[2] || '';
    s = s.slice(0, m.index) + s.slice(m.index + m[0].length);
    return { main: s, headers: this._parseHeader(body) };
  }

  _parseHeader(body) {
    const out = {};
    let s = String(body || '').trim().replace(/^\{|\}$/g, '');
    if (!s) return out;
    const parts = s.split(/[,;]\s*(?![^{}]*\})/);
    for (let p of parts) {
      p = p.trim();
      if (!p) continue;
      const eq = p.indexOf('=');
      const colon = p.indexOf(':');
      let k, v;
      if (eq > 0 && (colon < 0 || eq < colon)) {
        k = p.slice(0, eq).trim(); v = p.slice(eq + 1).trim();
      } else if (colon > 0) {
        k = p.slice(0, colon).trim(); v = p.slice(colon + 1).trim();
      } else continue;
      k = String(k).replace(/^["']|["']$/g, '');
      v = String(v).trim().replace(/^["']|["']$/g, '');
      if (v.indexOf('{{') >= 0) {
        try { v = String(this._eval(v.replace(/^\{\{|\}\}$/g, ''), { result: v })); } catch (e) {}
      }
      if (v === 'host') v = this.origin + '/';
      if (k && v) out[k] = v;
    }
    return out;
  }

  _splitJs(rule) {
    const s = String(rule || '');
    const idx = s.indexOf('@js:');
    if (idx < 0) return { main: s, js: '' };
    return { main: s.slice(0, idx).replace(/[\r\n]+$/, ''), js: s.slice(idx + 4).replace(/^\s*\n?/, '') };
  }

  _splitSuffix(main) {
    let s = String(main || '');
    let suffix = '';
    // replacement suffix: ##regex##repl or #regex#repl or #literal
    const m = s.match(/(\#\#?[^@\r\n]*)$/);
    if (m && m[1].length > 1) {
      suffix = m[1];
      s = s.slice(0, m.index);
    }
    return { body: s.trim(), suffix: suffix };
  }

  _applySuffix(val, suffix) {
    if (!suffix) return val;
    const one = x => {
      let t = String(x == null ? '' : x);
      if (!suffix) return t;
      try {
        if (suffix.indexOf('##') === 0) {
          const rest = suffix.slice(2);
          const parts = rest.split('#');
          const re = new RegExp(parts[0], 'g');
          return t.replace(re, parts.length > 1 ? parts.slice(1).join('#') : '');
        }
        const parts = suffix.slice(1).split('#');
        if (parts.length >= 2) {
          return t.replace(new RegExp(parts[0], 'g'), parts.slice(1).join('#'));
        }
        // single '#': delete literal or regex match
        const lit = parts[0];
        try { return t.replace(new RegExp(lit, 'g'), ''); } catch (e) {
          return t.split(lit).join('');
        }
      } catch (e) { return t; }
    };
    if (Array.isArray(val)) return val.map(one);
    return one(val);
  }

  _splitAlternatives(body) {
    const s = String(body || '').trim();
    if (!s) return [];
    // Prefer '||' when present, otherwise '|'
    let parts = s.indexOf('||') >= 0 ? s.split('||') : s.split('|');
    const out = [];
    for (let p of parts) {
      p = p.trim();
      if (p) out.push(p);
    }
    return out;
  }

  _toCss(seg) {
    let s = String(seg || '').trim();
    if (!s) return null;
    let take = null, skip = null;
    let m = s.match(/^(.+?)([!.](\d+))$/);
    if (m) {
      s = m[1].trim();
      if (m[2].charAt(0) === '!') skip = parseInt(m[3], 10);
      else take = parseInt(m[3], 10);
    }
    if (/^tag\./i.test(s)) s = s.replace(/^tag\./i, '');
    else if (/^class\./i.test(s)) s = '.' + s.replace(/^class\./i, '').trim().split(/\s+/).join('.');
    else if (/^id\./i.test(s)) s = '#' + s.replace(/^id\./i, '');
    return { css: s, take: take, skip: skip };
  }

  _snapshot(el) {
    if (!el) return null;
    const attrs = {};
    try {
      const a = el.attributes || {};
      for (const k of Object.keys(a)) attrs[k] = String(a[k]);
    } catch (e) {}
    let text = '', html = '';
    try { text = String(el.text == null ? '' : el.text); } catch (e) {}
    try { html = String(el.innerHTML == null ? '' : el.innerHTML); } catch (e) {}
    return { text: text, html: html, attrs: attrs, localName: String(el.localName || '') };
  }

  _xpathToChain(xp) {
    let s = String(xp || '').trim();
    let tail = null;
    let m = s.match(/\/text\(\)\s*$/);
    if (m) { tail = 'text'; s = s.slice(0, m.index); }
    m = s.match(/\/@([\w:-]+)\s*$/);
    if (m) { tail = m[1]; s = s.slice(0, m.index); }
    s = s.replace(/^\/+/, '');
    const out = [];
    for (let st of s.split('/')) {
      st = st.trim();
      if (!st) continue;
      const pm = st.match(/^([^\[]+)(.*)$/);
      let name = pm ? pm[1].trim() : st;
      const conds = pm ? pm[2] : '';
      if (name === '*') name = '';
      let css = name;
      const attrRe = /\[@([\w:-]+)(?:\s*=\s*['"]([^'"]*)['"])?\]/g;
      let am;
      while ((am = attrRe.exec(conds)) !== null) {
        if (am[2] != null) {
          if (am[1] === 'class' && am[2].indexOf(' ') >= 0) {
            css += '.' + am[2].trim().split(/\s+/).join('.');
          } else css += '[' + am[1] + '="' + am[2] + '"]';
        } else css += '[' + am[1] + ']';
      }
      if (css) out.push(css);
    }
    if (tail) out.push(tail);
    return out;
  }

  _cssChain(chain, html, isXPath) {
    let doc = null;
    try {
      doc = new HtmlDocument(String(html));
      let nodes = null;
      let finalAttr = null;
      const steps = chain.filter(x => x);
      for (let i = 0; i < steps.length; i++) {
        const st = steps[i];
        const isExtract = /^(text|textNodes|ownText|html|outerHtml|innerHTML)$/i.test(st);
        if (isExtract) { finalAttr = st; break; }
        // A known attribute name (e.g. "href", "data-src") terminates the selector chain.
        if (i > 0 && /^(href|src|data-[a-z0-9-]+|jhc-data|title|alt|content|value|url|cover|rel|target|style)$/i.test(st)) {
          finalAttr = st;
          break;
        }
        const spec = this._toCss(st);
        if (!spec || !spec.css) continue;
        let found = [];
        if (!nodes) {
          try { found = doc.querySelectorAll(spec.css) || []; } catch (e) { found = []; }
        } else {
          for (const n of nodes) {
            try { found = found.concat(n.querySelectorAll(spec.css) || []); } catch (e) {}
          }
        }
        if (spec.take != null) found = found.length > spec.take ? [found[spec.take]] : [];
        if (spec.skip != null) found = found.filter((_, idx) => idx !== spec.skip);
        nodes = found;
        if (!nodes.length) break;
      }
      if (finalAttr) {
        if (/^(text|textNodes|ownText)$/i.test(finalAttr)) {
          return (nodes || []).map(el => String(el.text || ''));
        }
        if (/^(html|outerHtml|innerHTML)$/i.test(finalAttr)) {
          return (nodes || []).map(el => String(el.innerHTML || ''));
        }
        return (nodes || []).map(el => {
          try { return el.attributes && el.attributes[finalAttr] != null ? String(el.attributes[finalAttr]) : ''; }
          catch (e) { return ''; }
        }).filter(Boolean);
      }
      if (nodes && nodes.length) {
        return nodes.map(el => this._snapshot(el)).filter(Boolean);
      }
      return [];
    } finally {
      if (doc) { try { doc.dispose(); } catch (e) {} }
    }
  }

  _jsonQuery(path, data) {
    let p = String(path || '').trim();
    if (!p || p === '.' || p === '$') return data;
    let cur = data;
    if (typeof cur === 'string') {
      try { cur = JSON.parse(cur); } catch (e) { return null; }
    }
    if (p.indexOf('$..') === 0) {
      const key = p.slice(3).replace(/\[\*\]/g, '').split('.')[0];
      const out = [];
      const walk = o => {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) { o.forEach(walk); return; }
        for (const k of Object.keys(o)) {
          if (k === key) out.push(o[k]);
          walk(o[k]);
        }
      };
      walk(cur);
      return out;
    }
    if (p.indexOf('$.') === 0) p = p.slice(2);
    else if (p.charAt(0) === '$') p = p.slice(1).replace(/^\./, '');
    const tokens = p.match(/[^.[\]]+|\[\*\]|\[\d+\]/g) || [];
    for (let tok of tokens) {
      if (cur == null) return null;
      if (tok === '[*]' || tok === '*') {
        if (Array.isArray(cur)) continue;
        if (typeof cur === 'object') cur = Object.keys(cur).map(k => cur[k]);
        else return null;
        continue;
      }
      if (/^\[\d+\]$/.test(tok)) { cur = cur[parseInt(tok.slice(1, -1), 10)]; continue; }
      if (Array.isArray(cur)) cur = cur.map(x => (x && typeof x === 'object') ? x[tok] : undefined).filter(x => x !== undefined);
      else if (typeof cur === 'object') cur = cur[tok];
      else return null;
    }
    return cur;
  }

  _evalPart(part, input, ctx) {
    part = String(part || '').trim();
    if (!part) return input;
    if (/^(text|textNodes|ownText|html|outerHtml|innerHTML)$/i.test(part)) {
      if (input && typeof input === 'object' && !Array.isArray(input)) {
        if (/html/i.test(part)) return input.html || '';
        return input.text != null ? input.text : (input.attrs && input.attrs[part] != null ? input.attrs[part] : '');
      }
      return input;
    }
    // Attribute / field name on a snapshot or plain object
    if (/^[a-zA-Z_][\w:-]*$/.test(part) && input && typeof input === 'object' && !Array.isArray(input)) {
      if (input.attrs && input.attrs[part] != null) return input.attrs[part];
      if (input[part] != null) return input[part];
    }
    // JSONPath style
    if (/^(\$\.?|\*|[\w$]+\s*(\.\s*[\w$*]+|\[)|\$?\.\.)/.test(part)) {
      const v = this._jsonQuery(part, input);
      if (v != null && v !== undefined) return v;
    }
    // Chain with '@' (CSS selector chain or selector@attr)
    if (part.indexOf('@') >= 0 || /^\/+/.test(part) || typeof input === 'string'
        || (input && typeof input === 'object' && input.html)) {
      let html = '';
      if (typeof input === 'string') html = input;
      else if (input && typeof input === 'object' && !Array.isArray(input)) html = input.html || input.text || '';
      else if (Array.isArray(input) && input.length && input[0] && input[0].html != null) {
        html = input.map(x => x.html || x.text || '').join('');
      }
      if (html && /<[a-z][\s\S]*>/i.test(html)) {
        const isXPath = /^\/+/.test(part);
        const chain = isXPath ? this._xpathToChain(part) : part.split('@').map(x => x.trim());
        const res = this._cssChain(chain, html, isXPath);
        if (res && res.length) return res.length === 1 && this._isPlainValue(res[0]) ? res[0] : res;
      }
      if (typeof input === 'string' && !/<[a-z][\s\S]*>/i.test(input)) {
        // plain field name on raw text (e.g. chapterName = 'text')
        if (part === 'text' || part === 'title' || part === 'name') return input;
      }
    }
    return null;
  }

  _isPlainValue(v) {
    return typeof v === 'string' || typeof v === 'number';
  }

  _runMain(main, input, ctx, wantList) {
    const { body, suffix } = this._splitSuffix(String(main || '').trim());
    const alts = this._splitAlternatives(body);
    for (const alt of alts) {
      const ands = alt.split('&&').map(x => x.trim()).filter(Boolean);
      let merged = null;
      for (const part of ands) {
        let v = this._evalPart(part, input, ctx);
        if ((v == null || v === '' || (Array.isArray(v) && !v.length)) && alts.length > 1) {
          merged = null; break;
        }
        if (v == null) v = '';
        if (merged == null) merged = v;
        else if (Array.isArray(merged) && Array.isArray(v)) merged = merged.concat(v);
        else if (Array.isArray(merged)) merged = merged.concat([v]);
        else merged = String(merged) + String(Array.isArray(v) ? v.join('') : v);
      }
      if (merged != null && merged !== '' && !(Array.isArray(merged) && !merged.length)) {
        return wantList ? this._asList(merged) : this._applySuffix(merged, suffix);
      }
    }
    return wantList ? [] : '';
  }

  _asList(v) {
    if (Array.isArray(v)) return v;
    if (v == null || v === '') return [];
    if (typeof v === 'object') return [v];
    try {
      const j = JSON.parse(String(v));
      if (Array.isArray(j)) return j;
      return [j];
    } catch (e) { return [String(v)]; }
  }

  parseValue(rule, input, ctx) {
    const hdr = this._stripHeader(rule);
    if (Object.keys(hdr.headers).length && ctx) ctx.headers = Object.assign(ctx.headers || {}, hdr.headers);
    const s = this._splitJs(hdr.main);
    let val = this._runMain(s.main, input, ctx, false);
    if (s.js) {
      try {
        const base = s.main.trim() ? val : input;
        const r = this._eval(s.js, Object.assign({}, ctx, { result: base }));
        if (r !== undefined && r !== null) val = r;
      } catch (e) { val = val || ''; }
    }
    return val;
  }

  parseList(rule, input, ctx) {
    const hdr = this._stripHeader(rule);
    if (Object.keys(hdr.headers).length && ctx) ctx.headers = Object.assign(ctx.headers || {}, hdr.headers);
    const s = this._splitJs(hdr.main);
    if (s.js && !s.main.trim()) {
      try {
        const r = this._eval(s.js, Object.assign({}, ctx, { result: input }));
        return this._asList(r);
      } catch (e) { return []; }
    }
    let list = this._runMain(s.main, input, ctx, true);
    if (s.js) {
      try {
        const r = this._eval(s.js, Object.assign({}, ctx, { result: list }));
        if (r !== undefined && r !== null) list = this._asList(r);
      } catch (e) {}
    }
    return this._asList(list);
  }

  buildUrl(ruleUrl, ctx) {
    const c = ctx || {};
    let s = String(ruleUrl || '').trim();
    if (!s || s === '#') return { url: '', headers: {} };
    let { main, headers } = this._stripHeader(s);
    const js = this._splitJs(main);
    main = js.main;
    // {{ expression }}
    main = main.replace(/\{\{([\s\S]*?)\}\}/g, (_, code) => {
      try { return String(this._eval(code, Object.assign({}, c, { result: c.result }))); }
      catch (e) { return ''; }
    });
    // {path} interpolation
    main = main.replace(/\{([^{}]+)\}/g, (_, path) => {
      if (/^\d+$/.test(path)) return path;
      try { return String(this.parseValue(path, c.item || c.book || c.result || '', c)); }
      catch (e) { return ''; }
    });
    if (c.keyword != null) main = main.replace(/searchKey/g, encodeURIComponent(c.keyword));
    if (c.page != null) main = main.replace(/searchPage/g, String(c.page));
    if (js.js) {
      try {
        const r = this._eval(js.js, Object.assign({}, c, { result: main }));
        if (r != null && r !== undefined) main = String(r);
      } catch (e) {}
    }
    const tail = this._stripHeader(main);
    if (Object.keys(tail.headers).length) headers = Object.assign(headers, tail.headers);
    main = tail.main;
    const abs = this.abs(main, c.baseUrl || this.base);
    return { url: abs, headers: Object.assign(this._defaultHeaders(), headers) };
  }

  async request(ruleUrl, ctx) {
    const built = this.buildUrl(ruleUrl, ctx);
    if (!built.url) return null;
    const resp = await Network.get(built.url, built.headers);
    if (resp.status < 200 || resp.status >= 400) {
      throw new Error('HTTP ' + resp.status + ' for ' + built.url);
    }
    return { body: String(resp.body || ''), url: built.url, headers: built.headers };
  }

  _first(v) {
    if (Array.isArray(v)) return v.length ? this._first(v[0]) : '';
    if (v == null) return '';
    if (typeof v === 'object') return v.text != null ? String(v.text) : '';
    return String(v);
  }

  _firstUrl(v, base) {
    return this.abs(this._first(v), base);
  }

  _tags(v, ns) {
    let arr = [];
    if (Array.isArray(v)) arr = v.map(x => this._first(x));
    else if (v != null && v !== '') arr = [String(v)];
    arr = arr.map(x => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const out = {};
    if (arr.length) out[ns] = arr;
    return out;
  }

  async search(keyword, page) {
    const r = this.r;
    const ctx = { keyword: keyword, page: page, searchKey: keyword, searchPage: page, baseUrl: this.base };
    const resp = await this.request(r.ruleSearchUrl, ctx);
    if (!resp) return { comics: [], maxPage: page };
    const list = this.parseList(r.ruleSearchList, resp.body, Object.assign({}, ctx, { result: resp.body, baseUrl: resp.url }));
    const comics = [];
    for (const item of list) {
      const ictx = Object.assign({}, ctx, { item: item, result: item, baseUrl: resp.url });
      const title = this._first(this.parseValue(r.ruleSearchName, item, ictx));
      if (!title) continue;
      const noteRule = r.ruleSearchNoteUrl || r.ruleSearchUrl;
      const note = this._firstUrl(this.parseValue(noteRule, item, ictx), resp.url);
      const cover = this._firstUrl(this.parseValue(r.ruleSearchCoverUrl || '', item, ictx), resp.url);
      const author = this._first(this.parseValue(r.ruleSearchAuthor || '', item, ictx));
      const kind = this.parseValue(r.ruleSearchKind || '', item, ictx);
      const tags = [];
      if (author) tags.push(author);
      if (kind) tags = tags.concat(Array.isArray(kind) ? kind.map(x => this._first(x)) : [String(kind)]);
      comics.push(new Comic({
        id: note || title,
        title: title,
        cover: cover,
        subtitle: author || undefined,
        tags: tags
      }));
    }
    return { comics: comics, maxPage: page + (comics.length ? 10 : 0) };
  }

  async loadInfo(id) {
    const r = this.r;
    const detailUrl = this.abs(id, this.base);
    const ctx = { baseUrl: detailUrl, book: { url: detailUrl } };
    const resp = await this.request(detailUrl, ctx);
    const body = resp ? resp.body : '';
    const base = resp ? resp.url : detailUrl;
    const ictx = Object.assign({}, ctx, { result: body, baseUrl: base });
    const title = this._first(this.parseValue(r.ruleBookName || r.ruleSearchName || '', body, ictx)) ||
      String(id).split('/').filter(Boolean).pop() || 'Untitled';
    const cover = this._firstUrl(this.parseValue(r.ruleCoverUrl || r.ruleSearchCoverUrl || '', body, ictx), base);
    const desc = this._first(this.parseValue(r.ruleIntroduce || '', body, ictx));
    const author = this._first(this.parseValue(r.ruleBookAuthor || '', body, ictx));
    const kind = this.parseValue(r.ruleBookKind || '', body, ictx);
    const tags = Object.assign({}, this._tags(author, 'author'), this._tags(kind, 'genre'));
    const chapters = [];
    let chList = [];
    try { chList = this.parseList(r.ruleChapterList, body, ictx); } catch (e) { chList = []; }
    ctx.chapters = chList;
    const seen = {};
    for (const ch of chList) {
      const cctx = Object.assign({}, ctx, { chapter: ch, item: ch, result: ch, baseUrl: base });
      const cTitle = this._first(this.parseValue(r.ruleChapterName, ch, cctx));
      const cUrl = this._firstUrl(this.parseValue(r.ruleContentUrl, ch, cctx), base);
      if (!cUrl || seen[cUrl]) continue;
      seen[cUrl] = true;
      chapters.push({ id: cUrl, title: cTitle || cUrl.split('/').filter(Boolean).pop() || 'Chapter' });
    }
    return new ComicDetails({
      title: title,
      cover: cover,
      description: desc || undefined,
      tags: tags,
      chapters: chapters.length ? chapters : null,
      url: detailUrl
    });
  }

  async loadEp(comicId, epId) {
    const r = this.r;
    const epUrl = epId ? this.abs(epId, this.base) : this.abs(comicId, this.base);
    const ctx = { baseUrl: epUrl, chapter: { url: epUrl }, book: { url: this.abs(comicId, this.base) } };
    const resp = await this.request(epUrl, ctx);
    const body = resp ? resp.body : '';
    const base = resp ? resp.url : epUrl;
    const ictx = Object.assign({}, ctx, { result: body, baseUrl: base, content: body });
    ctx.content = body;
    let imgs = this.parseList(r.ruleBookContent, body, ictx);
    const out = [];
    const seen = {};
    for (const x of imgs) {
      const u = this._firstUrl(x, base);
      if (u && !seen[u]) { seen[u] = true; out.push(u); }
    }
    return { images: out };
  }

  imageConfig(key) {
    const u = this.abs(key, this.base);
    const h = this._defaultHeaders();
    return { url: u, headers: h };
  }
}

class YckSourceYCK18COMICORGC22236 extends ComicSource {
  name = "禁漫天堂 🔞🈲";
  key = "yck_18comic_org_c22236";
  version = "1.0.0";
  minAppVersion = "1.16.0";
  url = "https://cdn.jsdelivr.net/gh/aSampras/venera-sources@main/scripts/yck_18comic_org_c22236.js";
  engine = new YckRuleEngine({"bookDelayTime":"","bookSingleThread":"否","bookSourceGroup":"综合","bookSourceName":"禁漫天堂 🔞🈲","bookSourceType":"漫画","bookSourceUrl":"https://18comic.org","enable":true,"httpUserAgent":"","lastUpdateTime":0,"loginUrl":"","loginUrlResult":"","ruleBookAuthor":"","ruleBookContent":".scramble-page@img@data-original","ruleBookContentDecoder":"@js:\ntry{\nvar Magua = new JavaImporter();\nMagua.importPackage(\n    Packages.java.io,\n    Packages.android.graphics\n);\nwith(Magua){\n  baseUrl.match(/photos\\/(\\d+)?\\/(\\d+)?/);\n  let bookId = RegExp.$1;\n  let imgId = RegExp.$2;\n    if( baseUrl.search(\"gif\")!=-1||bookId < \"268850\" ){\n      result;\n    } else {\n      if (Number(bookId) > 421925) {\n        let md5 = ycy.MD5(ycy.toBytes(bookId + imgId));\n        let ascii = md5.substr(-1).charCodeAt(0);\n        var num = (ascii % 8 + 1) * 2;\n    } else if (Number(bookId) >= 268850) {\n        let md5 = ycy.MD5(ycy.toBytes(bookId + imgId));\n        let ascii = md5.substr(-1).charCodeAt(0);\n        var num = (ascii % 10 + 1) * 2;\n    } else {\n        var num = 10;\n    }\nvar img = BitmapFactory.decodeByteArray(result, 0, result.length);\nvar height = img.getHeight();\nvar width = img.getWidth();\nvar y = Math.floor(height / num);\nvar remainder = height % num;\nvar newImg = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);\n    let canvas = new Canvas(newImg);\n    for (let i = 1; i <= num; i++) {\n        var h = i === num ? remainder : 0;\n        canvas.drawBitmap(Bitmap.createBitmap(img, 0, y * (i - 1), width, y + h), 0, height - y * i - h, null);\n    }\n    var newbit = new ByteArrayOutputStream();\n    newImg.compress(Bitmap.CompressFormat.PNG, 100, newbit);\n     newbit.toByteArray();\n      }\n   }\n} catch (err){\n   ycy.toast(err.toString());\n}","ruleBookKind":"id.intro-block@class.tag-block.2@tag.span.0@text","ruleBookLastChapter":"id.episode-block@tag.a.-1@text","ruleBookName":"","ruleBookUrlPattern":"","ruleChapterId":"","ruleChapterList":"id.episode-block@class.episode@tag.a||class.read-block.0@tag.a","ruleChapterName":"text","ruleChapterParentId":"","ruleChapterParentName":"","ruleChapterUrl":"","ruleChapterUrlNext":"","ruleContentUrl":"href","ruleContentUrlNext":"a.prevnext@href","ruleCoverDecoder":"","ruleCoverUrl":"","ruleFindUrl":"最新::https://18comic.org/albums?o=mr&page=searchPage\n短篇::https://18comic.org/albums/short?page=searchPage\n单本::https://18comic.org/albums/single?page=searchPage\n同人::https://18comic.org/albums/doujin?page=searchPage\n韩漫::https://18comic.org/albums/hanman?page=searchPage\n总排行::https://18comic.org/albums?o=mv&page=searchPage\n月排行::https://18comic.org/albums?t=m&o=mv&page=searchPage\n周排行::https://18comic.org/albums?o=mv&t=w&page=searchPage\nCosplay::https://18comic.org/albums/another/sub/cosplay?page=searchPage\n3D::https://18comic.org/search/photos?search_query=3D&page=searchPage\n無修正::https://18comic.org/search/photos?search_query=無修正&page=searchPage\n劇情向::https://18comic.org/search/photos?search_query=劇情向&page=searchPage\n青年漫::https://18comic.org/search/photos?search_query=青年漫&page=searchPage\n校服::https://18comic.org/search/photos?search_query=校服&page=searchPage\n純愛::https://18comic.org/search/photos?search_query=純愛&page=searchPage\n人妻::https://18comic.org/search/photos?search_query=人妻&page=searchPage\n教師::https://18comic.org/search/photos?search_query=教師&page=searchPage\n百合::https://18comic.org/search/photos?search_query=百合&page=searchPage\nYaoi::https://18comic.org/search/photos?search_query=Yaoi&page=searchPage\n性轉::https://18comic.org/search/photos?search_query=性轉&page=searchPage\nNTR::https://18comic.org/search/photos?search_query=NTR&page=searchPage\n女裝::https://18comic.org/search/photos?search_query=女裝&page=searchPage\n癡女::https://18comic.org/search/photos?search_query=癡女&page=searchPage\n全彩::https://18comic.org/search/photos?search_query=全彩&page=searchPage\n女性向::https://18comic.org/search/photos?search_query=女性向&page=searchPage\n完結::https://18comic.org/search/photos?search_query=完結&page=searchPage\n純愛::https://18comic.org/search/photos?search_query=純愛&page=searchPage\n禁漫漢化組::https://18comic.org/search/photos?search_query=禁漫漢化組&page=searchPage\n御姐::https://18comic.org/search/photos?search_query=御姐&page=searchPage\n熟女::https://18comic.org/search/photos?search_query=熟女&page=searchPage\n巨乳::https://18comic.org/search/photos?search_query=巨乳&page=searchPage\n貧乳::https://18comic.org/search/photos?search_query=貧乳&page=searchPage\n女性支配::https://18comic.org/search/photos?search_query=女性支配&page=searchPage\n教師::https://18comic.org/search/photos?search_query=教師&page=searchPage\n女僕::https://18comic.org/search/photos?search_query=女僕&page=searchPage\n護士::https://18comic.org/search/photos?search_query=護士&page=searchPage\n泳裝::https://18comic.org/search/photos?search_query=泳裝&page=searchPage\n眼鏡::https://18comic.org/search/photos?search_query=眼鏡&page=searchPage\n連褲襪::https://18comic.org/search/photos?search_query=連褲襪&page=searchPage\n其他制服::https://18comic.org/search/photos?search_query=其他制服&page=searchPage\n兔女郎::https://18comic.org/search/photos?search_query=兔女郎&page=searchPage\n群交::https://18comic.org/search/photos?search_query=群交&page=searchPage\n足交::https://18comic.org/search/photos?search_query=足交&page=searchPage\n束縛::https://18comic.org/search/photos?search_query=束縛&page=searchPage\n肛交::https://18comic.org/search/photos?search_query=肛交&page=searchPage\n阿黑顏::https://18comic.org/search/photos?search_query=阿黑顏&page=searchPage\n藥物::https://18comic.org/search/photos?search_query=藥物&page=searchPage\n扶他::https://18comic.org/search/photos?search_query=扶他&page=searchPage\n調教::https://18comic.org/search/photos?search_query=調教&page=searchPage\n野外露出::https://18comic.org/search/photos?search_query=野外露出&page=searchPage\n催眠::https://18comic.org/search/photos?search_query=催眠&page=searchPage\n自慰::https://18comic.org/search/photos?search_query=自慰&page=searchPage\n觸手::https://18comic.org/search/photos?search_query=觸手&page=searchPage\n獸交::https://18comic.org/search/photos?search_query=獸交&page=searchPage\n亞人::https://18comic.org/search/photos?search_query=亞人&page=searchPage\n怪物女孩::https://18comic.org/search/photos?search_query=怪物女孩&page=searchPage\n皮物::https://18comic.org/search/photos?search_query=皮物&page=searchPage\nryona::https://18comic.org/search/photos?search_query=ryona&page=searchPage\nCG::https://18comic.org/search/photos?search_query=CG&page=searchPage\n重口::https://18comic.org/search/photos?search_query=重口&page=searchPage\n非H::https://18comic.org/search/photos?search_query=非H&page=searchPage\n血腥暴力::https://18comic.org/search/photos?search_query=血腥暴力&page=searchPage\n站長推薦::https://18comic.org/search/photos?search_query=站長推薦&page=searchPage","ruleIntroduce":"[property=\"og:description\"]@content","ruleSearchAuthor":"class.title-truncate.1@text","ruleSearchCoverDecoder":"","ruleSearchCoverUrl":"img@data-original||img@src","ruleSearchKind":"class.title-truncate.2@text","ruleSearchLastChapter":"","ruleSearchList":".p-b-15","ruleSearchName":"class.title-truncate.0@text","ruleSearchNoteUrl":"tag.a.0@href","ruleSearchUrl":"https://18comic.org/search/photos?search_query=searchKey&main_tag=0","ruleSearchUrlNext":"a.prevnext@href","serialNumber":620,"sourceRemark":"","weight":3});
  search = {
    optionList: [],
    load: async (keyword, options, page) => this.engine.search(keyword, page)
  };
  comic = {
    loadInfo: async id => this.engine.loadInfo(id),
    loadEp: async (comicId, epId) => this.engine.loadEp(comicId, epId),
    onImageLoad: key => this.engine.imageConfig(key),
    onThumbnailLoad: key => this.engine.imageConfig(key),
    onClickTag: (namespace, tag) => ({ page: "search", attributes: { text: tag } })
  };
}
