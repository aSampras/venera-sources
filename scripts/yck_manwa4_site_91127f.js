// Converted from yck2026.fun/yiciyuan/tuyuans/json/id/74.json (entry #137)
// Original: 水_漫蛙🔞 | https://manwa4.site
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

class YckSourceYCKMANWA4SITE91127F extends ComicSource {
  name = "水_漫蛙🔞";
  key = "yck_manwa4_site_91127f";
  version = "1.0.0";
  minAppVersion = "1.16.0";
  url = "https://cdn.jsdelivr.net/gh/aSampras/venera-sources@main/scripts/yck_manwa4_site_91127f.js";
  engine = new YckRuleEngine({"bookDelayTime":"","bookSingleThread":"否","bookSourceGroup":"🔞【18禁】","bookSourceName":"水_漫蛙🔞","bookSourceType":"漫画","bookSourceUrl":"https://manwa4.site","enable":true,"httpUserAgent":"Mozilla/5.0 (Windows NT 6.1; WOW64; rv:34.0) Gecko/20100101 Firefox/34.0","lastUpdateTime":0,"loginUrl":"","loginUrlResult":"","ruleBookAuthor":".detail-main-info-value@text","ruleBookContent":".content-img@src","ruleBookContentDecoder":"","ruleBookKind":".detail-main-info-class a@text","ruleBookLastChapter":"id.detail-list-select@tag.a.-1@text","ruleBookName":".detail-main-info-title@text","ruleBookUrlPattern":"","ruleChapterId":"","ruleChapterList":"id.detail-list-select@tag.a","ruleChapterName":"text","ruleChapterParentId":"","ruleChapterParentName":"","ruleChapterUrl":"","ruleChapterUrlNext":"","ruleContentUrl":"href","ruleContentUrlNext":"","ruleCoverUrl":".detail-main-cover img@data-original","ruleFindUrl":"最近更新::https://manwa4.site/getUpdate?page={{15*(searchPage-1)}}\n一般向::https://manwa4.site/getBooks?page=searchPage&gender=2\nBL向::https://manwa4.site/getBooks?page=searchPage&gender=0\n禁漫::https://manwa4.site/getBooks?page=searchPage&gender=1\n韩国::https://manwa4.site/getBooks?page=searchPage&area=2\n日漫::https://manwa4.site/getBooks?page=searchPage&area=3\n国漫::https://manwa4.site/getBooks?page=searchPage&area=4\n台漫::https://manwa4.site/getBooks?page=searchPage&area=5\n其他::https://manwa4.site/getBooks?page=searchPage&area=6\n连载中::https://manwa4.site/getBooks?page=searchPage\n完结::https://manwa4.site/getBooks?page=searchPage\n19R::https://manwa4.site/getBooks?page=searchPage-1&tag=19R\n韩漫::https://manwa4.site/getBooks?page=searchPage-1&tag=韩漫\n日漫::https://manwa4.site/getBooks?page=searchPage-1&tag=日漫\n恋爱::https://manwa4.site/getBooks?page=searchPage-1&tag=恋爱\n都市::https://manwa4.site/getBooks?page=searchPage-1&tag=都市\n巨乳::https://manwa4.site/getBooks?page=searchPage-1&tag=巨乳\n校园::https://manwa4.site/getBooks?page=searchPage-1&tag=校园\n搞笑::https://manwa4.site/getBooks?page=searchPage-1&tag=搞笑\n少女::https://manwa4.site/getBooks?page=searchPage-1&tag=少女\n热血::https://manwa4.site/getBooks?page=searchPage-1&tag=热血\n玄幻::https://manwa4.site/getBooks?page=searchPage-1&tag=玄幻\n纯爱::https://manwa4.site/getBooks?page=searchPage-1&tag=纯爱\n宅系::https://manwa4.site/getBooks?page=searchPage-1&tag=宅系\n年下::https://manwa4.site/getBooks?page=searchPage-1&tag=年下\n国漫::https://manwa4.site/getBooks?page=searchPage-1&tag=国漫\n色气受::https://manwa4.site/getBooks?page=searchPage-1&tag=色气受\n穿越::https://manwa4.site/getBooks?page=searchPage-1&tag=穿越\n甜文::https://manwa4.site/getBooks?page=searchPage-1&tag=甜文\n腹黑攻::https://manwa4.site/getBooks?page=searchPage-1&tag=腹黑攻\n古风::https://manwa4.site/getBooks?page=searchPage-1&tag=古风\n奇幻::https://manwa4.site/getBooks?page=searchPage-1&tag=奇幻\n大尺度::https://manwa4.site/getBooks?page=searchPage-1&tag=大尺度\n勾引::https://manwa4.site/getBooks?page=searchPage-1&tag=勾引\n剧情::https://manwa4.site/getBooks?page=searchPage-1&tag=剧情\n其他::https://manwa4.site/getBooks?page=searchPage-1&tag=其他\n悬疑::https://manwa4.site/getBooks?page=searchPage-1&tag=悬疑\n非现代::https://manwa4.site/getBooks?page=searchPage-1&tag=非现代\n冒险::https://manwa4.site/getBooks?page=searchPage-1&tag=冒险\n性感::https://manwa4.site/getBooks?page=searchPage-1&tag=性感\n3D::https://manwa4.site/getBooks?page=searchPage-1&tag=3D\n多人::https://manwa4.site/getBooks?page=searchPage-1&tag=多人\n15R::https://manwa4.site/getBooks?page=searchPage-1&tag=15R\n生活::https://manwa4.site/getBooks?page=searchPage-1&tag=生活\n戏剧::https://manwa4.site/getBooks?page=searchPage-1&tag=戏剧\n日常::https://manwa4.site/getBooks?page=searchPage-1&tag=日常\n职场::https://manwa4.site/getBooks?page=searchPage-1&tag=职场\n后宫::https://manwa4.site/getBooks?page=searchPage-1&tag=后宫\n美人::https://manwa4.site/getBooks?page=searchPage-1&tag=美人\nABO::https://manwa4.site/getBooks?page=searchPage-1&tag=ABO\n调教::https://manwa4.site/getBooks?page=searchPage-1&tag=调教\n动作::https://manwa4.site/getBooks?page=searchPage-1&tag=动作\n傲娇受::https://manwa4.site/getBooks?page=searchPage-1&tag=傲娇受\n青梅竹马::https://manwa4.site/getBooks?page=searchPage-1&tag=青梅竹马\n忠犬攻::https://manwa4.site/getBooks?page=searchPage-1&tag=忠犬攻\n小说改编::https://manwa4.site/getBooks?page=searchPage-1&tag=小说改编\n少男::https://manwa4.site/getBooks?page=searchPage-1&tag=少男\n正妹::https://manwa4.site/getBooks?page=searchPage-1&tag=正妹\n重生::https://manwa4.site/getBooks?page=searchPage-1&tag=重生\n总裁::https://manwa4.site/getBooks?page=searchPage-1&tag=总裁\n伦理::https://manwa4.site/getBooks?page=searchPage-1&tag=伦理\n壮受::https://manwa4.site/getBooks?page=searchPage-1&tag=壮受\n兽耳::https://manwa4.site/getBooks?page=searchPage-1&tag=兽耳\n可爱受::https://manwa4.site/getBooks?page=searchPage-1&tag=可爱受\n黑道::https://manwa4.site/getBooks?page=searchPage-1&tag=黑道\n治愈::https://manwa4.site/getBooks?page=searchPage-1&tag=治愈\n乱伦::https://manwa4.site/getBooks?page=searchPage-1&tag=乱伦\n浪漫::https://manwa4.site/getBooks?page=searchPage-1&tag=浪漫\n娱乐圈::https://manwa4.site/getBooks?page=searchPage-1&tag=娱乐圈\n淫乱::https://manwa4.site/getBooks?page=searchPage-1&tag=淫乱\n连载::https://manwa4.site/getBooks?page=searchPage-1&tag=连载\nSM/BDSM::https://manwa4.site/getBooks?page=searchPage-1&tag=SM/BDSM\n爆笑::https://manwa4.site/getBooks?page=searchPage-1&tag=爆笑\n改编::https://manwa4.site/getBooks?page=searchPage-1&tag=改编\n黑皮::https://manwa4.site/getBooks?page=searchPage-1&tag=黑皮\n大女主::https://manwa4.site/getBooks?page=searchPage-1&tag=大女主\n重逢::https://manwa4.site/getBooks?page=searchPage-1&tag=重逢\n年龄差::https://manwa4.site/getBooks?page=searchPage-1&tag=年龄差\n兽人::https://manwa4.site/getBooks?page=searchPage-1&tag=兽人\n魔幻::https://manwa4.site/getBooks?page=searchPage-1&tag=魔幻\n战斗::https://manwa4.site/getBooks?page=searchPage-1&tag=战斗\n虐文::https://manwa4.site/getBooks?page=searchPage-1&tag=虐文\n体型差::https://manwa4.site/getBooks?page=searchPage-1&tag=体型差\n宫廷::https://manwa4.site/getBooks?page=searchPage-1&tag=宫廷\n霸总::https://manwa4.site/getBooks?page=searchPage-1&tag=霸总\n恐怖::https://manwa4.site/getBooks?page=searchPage-1&tag=恐怖\n制服::https://manwa4.site/getBooks?page=searchPage-1&tag=制服\n透视::https://manwa4.site/getBooks?page=searchPage-1&tag=透视\n少年::https://manwa4.site/getBooks?page=searchPage-1&tag=少年\n人妻::https://manwa4.site/getBooks?page=searchPage-1&tag=人妻\n女大学生::https://manwa4.site/getBooks?page=searchPage-1&tag=女大学生\n巨屌::https://manwa4.site/getBooks?page=searchPage-1&tag=巨屌\n同居::https://manwa4.site/getBooks?page=searchPage-1&tag=同居\n男孕::https://manwa4.site/getBooks?page=searchPage-1&tag=男孕\n偷情::https://manwa4.site/getBooks?page=searchPage-1&tag=偷情\n多CP::https://manwa4.site/getBooks?page=searchPage-1&tag=多CP\nSM::https://manwa4.site/getBooks?page=searchPage-1&tag=SM\n修真::https://manwa4.site/getBooks?page=searchPage-1&tag=修真\n惊悚::https://manwa4.site/getBooks?page=searchPage-1&tag=惊悚\n淫荡::https://manwa4.site/getBooks?page=searchPage-1&tag=淫荡\n出版::https://manwa4.site/getBooks?page=searchPage-1&tag=出版\n唯美::https://manwa4.site/getBooks?page=searchPage-1&tag=唯美\n办公室::https://manwa4.site/getBooks?page=searchPage-1&tag=办公室\n科幻::https://manwa4.site/getBooks?page=searchPage-1&tag=科幻\n肉欲::https://manwa4.site/getBooks?page=searchPage-1&tag=肉欲\n演艺圈::https://manwa4.site/getBooks?page=searchPage-1&tag=演艺圈\n群交::https://manwa4.site/getBooks?page=searchPage-1&tag=群交\n女学生::https://manwa4.site/getBooks?page=searchPage-1&tag=女学生\n女装::https://manwa4.site/getBooks?page=searchPage-1&tag=女装\n大叔::https://manwa4.site/getBooks?page=searchPage-1&tag=大叔\n复仇::https://manwa4.site/getBooks?page=searchPage-1&tag=复仇\n魔法::https://manwa4.site/getBooks?page=searchPage-1&tag=魔法\n逆袭::https://manwa4.site/getBooks?page=searchPage-1&tag=逆袭\n掰弯::https://manwa4.site/getBooks?page=searchPage-1&tag=掰弯\n戏剧::https://manwa4.site/getBooks?page=searchPage-1&tag=戏剧\n三角关系::https://manwa4.site/getBooks?page=searchPage-1&tag=三角关系\n吸血鬼::https://manwa4.site/getBooks?page=searchPage-1&tag=吸血鬼\n有夫之妇::https://manwa4.site/getBooks?page=searchPage-1&tag=有夫之妇\n诱惑::https://manwa4.site/getBooks?page=searchPage-1&tag=诱惑\n性爱::https://manwa4.site/getBooks?page=searchPage-1&tag=性爱\n爱情::https://manwa4.site/getBooks?page=searchPage-1&tag=爱情\n武侠::https://manwa4.site/getBooks?page=searchPage-1&tag=武侠\n女王受::https://manwa4.site/getBooks?page=searchPage-1&tag=女王受\nNTR::https://manwa4.site/getBooks?page=searchPage-1&tag=NTR\n呆萌受::https://manwa4.site/getBooks?page=searchPage-1&tag=呆萌受\n温柔攻::https://manwa4.site/getBooks?page=searchPage-1&tag=温柔攻\n真人::https://manwa4.site/getBooks?page=searchPage-1&tag=真人\n架空::https://manwa4.site/getBooks?page=searchPage-1&tag=架空\n健气受::https://manwa4.site/getBooks?page=searchPage-1&tag=健气受\n灵异::https://manwa4.site/getBooks?page=searchPage-1&tag=灵异\n校服::https://manwa4.site/getBooks?page=searchPage-1&tag=校服\n短篇合集::https://manwa4.site/getBooks?page=searchPage-1&tag=短篇合集\n出轨::https://manwa4.site/getBooks?page=searchPage-1&tag=出轨\n强迫::https://manwa4.site/getBooks?page=searchPage-1&tag=强迫\n萝莉::https://manwa4.site/getBooks?page=searchPage-1&tag=萝莉\n年上::https://manwa4.site/getBooks?page=searchPage-1&tag=年上\n师生::https://manwa4.site/getBooks?page=searchPage-1&tag=师生\n全彩::https://manwa4.site/getBooks?page=searchPage-1&tag=全彩\n虐心::https://manwa4.site/getBooks?page=searchPage-1&tag=虐心\n过膝袜::https://manwa4.site/getBooks?page=searchPage-1&tag=过膝袜\n推理::https://manwa4.site/getBooks?page=searchPage-1&tag=推理\n骨科/伪骨科::https://manwa4.site/getBooks?page=searchPage-1&tag=骨科/伪骨科\n知音漫客::https://manwa4.site/getBooks?page=searchPage-1&tag=知音漫客\n超能力::https://manwa4.site/getBooks?page=searchPage-1&tag=超能力\n霸道攻::https://manwa4.site/getBooks?page=searchPage-1&tag=霸道攻\n系统::https://manwa4.site/getBooks?page=searchPage-1&tag=系统\n高潮::https://manwa4.site/getBooks?page=searchPage-1&tag=高潮\n不伦::https://manwa4.site/getBooks?page=searchPage-1&tag=不伦\n漫客栈::https://manwa4.site/getBooks?page=searchPage-1&tag=漫客栈\n人外::https://manwa4.site/getBooks?page=searchPage-1&tag=人外\n青春::https://manwa4.site/getBooks?page=searchPage-1&tag=青春\n黑白::https://manwa4.site/getBooks?page=searchPage-1&tag=黑白\n高甜::https://manwa4.site/getBooks?page=searchPage-1&tag=高甜\n励志::https://manwa4.site/getBooks?page=searchPage-1&tag=励志\n修仙::https://manwa4.site/getBooks?page=searchPage-1&tag=修仙\n长条::https://manwa4.site/getBooks?page=searchPage-1&tag=长条\n双向暗恋::https://manwa4.site/getBooks?page=searchPage-1&tag=双向暗恋\n傲娇攻::https://manwa4.site/getBooks?page=searchPage-1&tag=傲娇攻\n脑洞::https://manwa4.site/getBooks?page=searchPage-1&tag=脑洞\n病娇攻::https://manwa4.site/getBooks?page=searchPage-1&tag=病娇攻\n契约关系::https://manwa4.site/getBooks?page=searchPage-1&tag=契约关系\n萌系::https://manwa4.site/getBooks?page=searchPage-1&tag=萌系\n玩具::https://manwa4.site/getBooks?page=searchPage-1&tag=玩具\n主仆关系::https://manwa4.site/getBooks?page=searchPage-1&tag=主仆关系\n口交::https://manwa4.site/getBooks?page=searchPage-1&tag=口交\n装逼::https://manwa4.site/getBooks?page=searchPage-1&tag=装逼\n血腥::https://manwa4.site/getBooks?page=searchPage-1&tag=血腥\n鬼怪::https://manwa4.site/getBooks?page=searchPage-1&tag=鬼怪\n囚禁::https://manwa4.site/getBooks?page=searchPage-1&tag=囚禁\n肛交::https://manwa4.site/getBooks?page=searchPage-1&tag=肛交\n丧尸::https://manwa4.site/getBooks?page=searchPage-1&tag=丧尸\n初恋::https://manwa4.site/getBooks?page=searchPage-1&tag=初恋\n剧情向::https://manwa4.site/getBooks?page=searchPage-1&tag=剧情向\n性欲::https://manwa4.site/getBooks?page=searchPage-1&tag=性欲\n橘味::https://manwa4.site/getBooks?page=searchPage-1&tag=橘味","ruleIntroduce":".detail-desc@text","ruleSearchAuthor":".book-list-info-bottom-item@text||$.author_name@js:result.replace(\"作者：\",\"\")","ruleSearchCoverUrl":".book-list-cover-img@data-original||$.cover_url","ruleSearchKind":".book-list-info-bottom-right-font@text||$.tags","ruleSearchLastChapter":"$.last_chapter.chapter_name||$.last_chapter","ruleSearchList":".book-list li||$.books","ruleSearchName":".book-list-info-title@text||$.book_name","ruleSearchNoteUrl":"tag.a.0@href||$.id@js:\"https://manwa4.site/book/\"+result.match(/\\d+/)","ruleSearchUrl":"https://manwa4.site/search?keyword=searchKey","ruleSearchUrlNext":"","serialNumber":385,"sourceRemark":"","weight":843});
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
