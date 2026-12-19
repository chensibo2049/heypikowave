/* Extension Launch Check — page script.
   Every check runs in this page: no network requests, no storage, nothing saved. */

(() => {
  'use strict';

  // ---------- Bilingual page text (same scheme as the other work pages) ----------

  const languages = document.querySelector('.languages');
  const text = Array.from(document.querySelectorAll('[data-en]'), node => ({
    node, zh: Array.from(node.childNodes), en: node.dataset.en
  }));
  const labels = Array.from(document.querySelectorAll('[data-label]'), node => ({
    node, zh: node.getAttribute('aria-label'), en: node.dataset.label
  }));
  const metas = Array.from(document.querySelectorAll('meta[data-en-content]'), node => ({
    node, zh: node.getAttribute('content'), en: node.dataset.enContent
  }));
  const placeholders = Array.from(document.querySelectorAll('[data-en-placeholder]'), node => ({
    node, zh: node.getAttribute('placeholder'), en: node.getAttribute('data-en-placeholder')
  }));
  // The English title needs a real space between its two nowrap words; it is empty in Chinese.
  const titleSpace = document.createTextNode('');
  document.querySelector('.tool-name-accent').before(titleSpace);

  const state = { lang: 'zh-CN', report: null, inputStatus: null, announced: false };
  const isEnglish = () => state.lang === 'en';
  const pair = (zh, en) => ({ zh, en });
  const pick = value => (isEnglish() ? value.en : value.zh);

  // ---------- Small helpers ----------

  function el(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const charCount = value => Array.from(value).length;

  function showValue(value) {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : json;
  }

  function valueKind(value) {
    if (value === null) return pair('空值（null）', 'null');
    if (Array.isArray(value)) return pair('数组', 'an array');
    if (typeof value === 'string') return pair('字符串', 'a string');
    if (typeof value === 'number') return pair('数字', 'a number');
    if (typeof value === 'boolean') return pair('布尔值', 'a boolean');
    return pair(String(typeof value), `a ${typeof value}`);
  }

  const finding = (titleZh, titleEn, detailZh, detailEn) => ({
    title: pair(titleZh, titleEn),
    detail: pair(detailZh, detailEn)
  });

  const joinZh = list => list.join('、');
  const joinEn = list => list.join(', ');

  // ---------- Report model ----------

  const GROUPS = [
    {
      key: 'must', zh: '要先改', en: 'Fix first', icon: '!',
      note: pair('不先处理会直接影响安装或审核，先改这些。', 'These get in the way of installing or passing review — fix them first.'),
      empty: pair('没有要先改的项。', 'Nothing to fix first.')
    },
    {
      key: 'suggest', zh: '建议改', en: 'Suggested', icon: '!',
      note: pair('不一定马上被拒，但审核和用户都会看，建议一起改掉。', 'They may not get you rejected right away, but reviewers and users will notice — worth fixing too.'),
      empty: pair('没有建议改的项。', 'No suggestions.')
    },
    {
      key: 'manual', zh: '手动检查', en: 'Check by hand', icon: '☐',
      note: pair('下面五项要在开发者后台自己准备和确认，工具看不到。', 'Five things you prepare and confirm yourself in the developer dashboard. The tool can’t see them.'),
      empty: pair('暂时没有手动检查项。', 'Nothing to check by hand.')
    },
    {
      key: 'pass', zh: '通过', en: 'Passed', icon: '✓',
      note: pair('这些已经符合规则，不用动。', 'These already meet the rules — nothing to change.'),
      empty: pair('暂时没有通过的项。', 'Nothing passed yet.')
    }
  ];

  // Fixed list: things only the developer dashboard can confirm.
  const MANUAL_ITEMS = [
    finding(
      '截图 ≥ 1 张（1280×800 或 640×400）',
      'At least 1 screenshot (1280×800 or 640×400)',
      '在开发者后台上传至少 1 张截图，尺寸为 1280×800 或 640×400。',
      'Upload at least one screenshot in the developer dashboard, sized 1280×800 or 640×400.'
    ),
    finding(
      '促销图 440×280',
      'Promo tile 440×280',
      '准备一张 440×280 的促销图（Promo tile），用在商店详情页。',
      'Prepare a 440×280 promo tile for the store listing.'
    ),
    finding(
      '隐私政策链接',
      'Privacy policy link',
      '填一个公开可访问的隐私政策地址，说明收集哪些数据、怎么用、怎么联系你。',
      'Provide a public privacy policy URL that says what data you collect, how you use it, and how to reach you.'
    ),
    finding(
      '权限用途说明',
      'Permission purpose notes',
      '在后台逐条写明每个权限用在哪项功能、为什么非它不可；高审查权限尤其要写清楚。',
      'In the dashboard, explain item by item which feature uses each permission and why nothing narrower works — especially high-review permissions.'
    ),
    finding(
      '单一用途说明',
      'Single-purpose statement',
      '用一句话说清扩展只做哪一件事，并确认所有功能都围绕它。',
      'Say in one sentence what single thing the extension does, and make sure every feature serves it.'
    )
  ];

  const HIGH_REVIEW = [
    'proxy', 'debugger', 'nativeMessaging', 'history', 'bookmarks', 'cookies',
    'management', 'tabs', 'webRequest', 'clipboardRead', 'geolocation',
    'declarativeNetRequest', 'webRequestBlocking', 'declarativeNetRequestWithHostAccess',
    'declarativeNetRequestFeedback', 'tabCapture', 'desktopCapture', 'pageCapture',
    'clipboardWrite', 'browsingData', 'contentSettings', 'downloads', 'topSites',
    'sessions', 'identity', 'privacy'
  ];

  const BROAD_MATCHES = ['<all_urls>', '*://*/*', '*://*', 'http://*/*', 'https://*/*', 'file:///*'];

  function broadMatches(list) {
    const found = [];
    for (const value of list) {
      const candidate = value.trim();
      if (BROAD_MATCHES.includes(candidate.toLowerCase()) && !found.includes(candidate)) {
        found.push(candidate);
      }
    }
    return found;
  }

  // ---------- Rules ----------

  function describeParseError(error, source) {
    const message = error && typeof error.message === 'string' ? error.message : '';
    let line = null;
    let column = null;
    const lineColumn = message.match(/line (\d+) column (\d+)/i);
    if (lineColumn) {
      line = Number(lineColumn[1]);
      column = Number(lineColumn[2]);
    } else {
      const position = message.match(/position (\d+)/i);
      if (position) {
        const offset = Math.min(Number(position[1]), source.length);
        const before = source.slice(0, offset);
        line = before.split('\n').length;
        column = before.length - before.lastIndexOf('\n');
      }
    }
    let cleaned = message
      .replace(/\s*in JSON at position \d+(?: \(line \d+ column \d+\))?/i, '')
      .replace(/\s*at position \d+(?: \(line \d+ column \d+\))?/i, '')
      .replace(/\s*\(line \d+ column \d+\)/i, '')
      .replace(/^JSON\.parse:\s*/i, '')
      .replace(/\.\s*$/, '')
      .trim();
    if (!cleaned) cleaned = 'unexpected token';
    const whereZh = line !== null && column !== null ? `（第 ${line} 行第 ${column} 列附近）` : '';
    const whereEn = line !== null && column !== null ? ` (around line ${line}, column ${column})` : '';
    return {
      zh: `浏览器解析失败${whereZh}：${cleaned}。请检查括号、逗号和双引号是否配对，改好后再点「检查」。`,
      en: `The browser couldn’t parse it${whereEn}: ${cleaned}. Check that the braces, commas, and double quotes match, then press “Check” again.`
    };
  }

  function earlyReport(kind, tone, verdictZh, verdictEn, mustItems) {
    return {
      kind,
      tone,
      verdict: pair(verdictZh, verdictEn),
      groups: { must: mustItems, suggest: [], manual: MANUAL_ITEMS, pass: [] }
    };
  }

  function checkManifest(raw) {
    const source = typeof raw === 'string' ? raw : '';

    if (source.trim() === '') {
      return earlyReport(
        'empty',
        'warn',
        '还没有内容：先粘贴 manifest.json 或选一个文件',
        'Nothing to check yet: paste manifest.json or choose a file',
        [finding(
          '还没有内容',
          'Nothing to check yet',
          '输入框是空的。把 manifest.json 的全部内容粘进来，或者点「选择文件」从电脑里选一份，再点「检查」。',
          'The box is empty. Paste the whole manifest.json, or use “Choose a file” to pick one from your computer, then press “Check”.'
        )]
      );
    }

    // A leading UTF-8 BOM (common on Windows) isn’t part of the JSON; drop it before parsing.
    const payload = source.replace(/^﻿/, '');
    let data;
    try {
      data = JSON.parse(payload);
    } catch (error) {
      const detail = describeParseError(error, payload);
      return earlyReport(
        'unreadable',
        'bad',
        '读不出来：manifest.json 不是合法的 JSON',
        'Couldn’t read it: manifest.json isn’t valid JSON',
        [finding('manifest.json 不是合法的 JSON', 'manifest.json isn’t valid JSON', detail.zh, detail.en)]
      );
    }

    if (!isObject(data)) {
      const kind = valueKind(data);
      return earlyReport(
        'unreadable',
        'bad',
        '读不出来：manifest.json 的最外层必须是对象',
        'Couldn’t read it: the top level of manifest.json must be an object',
        [finding(
          'manifest.json 的最外层必须是对象',
          'The top level of manifest.json must be an object',
          `现在最外层是${kind.zh}。manifest.json 要用一对花括号 { } 包住各个字段，例如 { "manifest_version": 3, "name": "…", "version": "1.0" }。`,
          `Right now the top level is ${kind.en}. manifest.json needs its fields wrapped in a pair of curly braces { }, for example { "manifest_version": 3, "name": "…", "version": "1.0" }.`
        )]
      );
    }

    const must = [];
    const suggest = [];
    const pass = [];

    // --- manifest_version ---
    if (!has(data, 'manifest_version')) {
      must.push(finding(
        '缺少 manifest_version',
        'manifest_version is missing',
        '必须写明 manifest_version，并且值要是数字 3。',
        'manifest_version is required, and its value must be the number 3.'
      ));
    } else if (data.manifest_version !== 3) {
      if (data.manifest_version === '3') {
        must.push(finding(
          'manifest_version 必须是数字 3，不能加引号',
          'manifest_version must be the number 3, without quotes',
          '现在写的是字符串 "3"。去掉引号，改成数字 3。',
          'It’s currently the string "3". Remove the quotes and write the number 3.'
        ));
      } else {
        must.push(finding(
          'manifest_version 必须是 3',
          'manifest_version must be 3',
          `现在写的是 ${showValue(data.manifest_version)}。扩展上架体检按 Manifest V3 检查；MV2 已不被 Chrome 网上应用店接受，请改成 3，并按 V3 调整后台脚本和权限。`,
          `It’s currently ${showValue(data.manifest_version)}. This check follows Manifest V3; the Chrome Web Store no longer accepts MV2, so set it to 3 and adjust your background script and permissions for V3.`
        ));
      }
    } else {
      pass.push(finding(
        'manifest_version 为 3',
        'manifest_version is 3',
        '用的是当前要求的 Manifest V3。',
        'It uses Manifest V3, which is what the store expects now.'
      ));
    }

    // --- name ---
    if (!has(data, 'name')) {
      must.push(finding(
        '缺少 name',
        'name is missing',
        'manifest.json 必须有 name，写扩展在商店和浏览器里显示的名字。',
        'manifest.json needs a name — the title shown in the store and in the browser.'
      ));
    } else if (typeof data.name !== 'string') {
      must.push(finding(
        'name 必须是字符串',
        'name must be a string',
        `现在写的是 ${showValue(data.name)}，要改成用双引号包起来的文字。`,
        `It’s currently ${showValue(data.name)}. Write the name as text inside double quotes.`
      ));
    } else if (data.name.trim() === '') {
      must.push(finding(
        'name 不能为空',
        'name can’t be empty',
        '把 name 填成实际的扩展名称。',
        'Fill in name with the extension’s actual title.'
      ));
    } else {
      const length = charCount(data.name);
      if (length > 75) {
        suggest.push(finding(
          'name 超过 75 个字符',
          'name is longer than 75 characters',
          `现在有 ${length} 个字符，商店列表建议不超过 75 个。删短一点，把核心功能放在前面。`,
          `It’s ${length} characters now; store listings should stay within 75. Shorten it and lead with the core function.`
        ));
      } else {
        pass.push(finding(
          `name 已填写（${length}/75 字符）`,
          `name is filled in (${length}/75 characters)`,
          '名称不为空，长度也在限制内。',
          'The name is present and within the length limit.'
        ));
      }
    }

    // --- description ---
    if (!has(data, 'description')) {
      must.push(finding(
        '缺少 description',
        'description is missing',
        'manifest.json 必须有 description，用一两句话说明扩展做什么。',
        'manifest.json needs a description — one or two sentences on what the extension does.'
      ));
    } else if (typeof data.description !== 'string') {
      must.push(finding(
        'description 必须是字符串',
        'description must be a string',
        `现在写的是 ${showValue(data.description)}，要改成用双引号包起来的文字。`,
        `It’s currently ${showValue(data.description)}. Write the description as text inside double quotes.`
      ));
    } else if (data.description.trim() === '') {
      must.push(finding(
        'description 不能为空',
        'description can’t be empty',
        '用一两句话写清扩展是做什么的。',
        'Write one or two sentences on what the extension does.'
      ));
    } else {
      const length = charCount(data.description);
      if (length > 132) {
        suggest.push(finding(
          'description 超过 132 个字符',
          'description is longer than 132 characters',
          `现在有 ${length} 个字符，商店列表建议不超过 132 个。删短一点，第一句就说清用途。`,
          `It’s ${length} characters now; store listings should stay within 132. Shorten it and say what it does in the first sentence.`
        ));
      } else {
        pass.push(finding(
          `description 已填写（${length}/132 字符）`,
          `description is filled in (${length}/132 characters)`,
          '简介不为空，长度也在限制内。',
          'The description is present and within the length limit.'
        ));
      }
    }

    // --- version ---
    if (!has(data, 'version')) {
      must.push(finding(
        '缺少 version',
        'version is missing',
        'manifest.json 必须有 version，比如 "1.0.0"。',
        'manifest.json needs a version, such as "1.0.0".'
      ));
    } else if (typeof data.version !== 'string') {
      must.push(finding(
        'version 必须是字符串',
        'version must be a string',
        `现在写的是 ${showValue(data.version)}。版本号要用双引号包起来，例如 "1.0.0"。`,
        `It’s currently ${showValue(data.version)}. Wrap the version in double quotes, like "1.0.0".`
      ));
    } else if (data.version.trim() === '') {
      must.push(finding(
        'version 不能为空',
        'version can’t be empty',
        '填一个版本号，比如 "1.0.0"。',
        'Fill in a version number, such as "1.0.0".'
      ));
    } else if (!/^\d+(\.\d+){0,3}$/.test(data.version)) {
      must.push(finding(
        'version 格式不对',
        'version has the wrong format',
        `现在写的是 ${showValue(data.version)}，不符合规则。版本号只能是 1 到 4 段数字，用点隔开，例如 "1"、"1.2"、"1.2.3"、"1.2.3.4"；不要带字母、空格或 v 前缀。`,
        `It’s currently ${showValue(data.version)}, which doesn’t fit the rule. A version is 1 to 4 numbers separated by dots — "1", "1.2", "1.2.3", or "1.2.3.4" — with no letters, spaces, or v prefix.`
      ));
    } else {
      pass.push(finding(
        `version 格式正确（${data.version}）`,
        `version format is valid (${data.version})`,
        '版本号符合「1 到 4 段数字、点分隔」的要求。',
        'The version follows the “1 to 4 dot-separated numbers” rule.'
      ));
    }

    // --- icons ---
    const ICON_SIZES = ['16', '48', '128'];
    const ICON_USES = {
      '16': pair('用在浏览器工具栏和扩展菜单', 'is used in the browser toolbar and extensions menu'),
      '48': pair('用在扩展管理页（chrome://extensions）', 'is used on the extensions page (chrome://extensions)'),
      '128': pair('用在安装页和商店列表', 'is used at install time and on the store listing')
    };
    if (!has(data, 'icons')) {
      suggest.push(finding(
        'icons 缺少 16、48、128 图标',
        'icons is missing 16, 48, and 128 sizes',
        '没有声明 icons。建议补上 16×16（浏览器工具栏和扩展菜单）、48×48（扩展管理页）、128×128（安装页和商店列表）三种尺寸的 PNG 图标。',
        'No icons are declared. Add 16×16 (browser toolbar and extensions menu), 48×48 (extensions page), and 128×128 (install and store listing) PNG icons.'
      ));
    } else if (!isObject(data.icons)) {
      must.push(finding(
        'icons 应该是对象',
        'icons should be an object',
        `现在写的是 ${showValue(data.icons)}。icons 要写成尺寸到图片路径的对应关系，例如 { "16": "icons/16.png", "48": "icons/48.png", "128": "icons/128.png" }。`,
        `It’s currently ${showValue(data.icons)}. icons should map sizes to image paths, for example { "16": "icons/16.png", "48": "icons/48.png", "128": "icons/128.png" }.`
      ));
    } else {
      const missing = ICON_SIZES.filter(size => typeof data.icons[size] !== 'string' || data.icons[size].trim() === '');
      if (missing.length > 0) {
        const sizes = missing.map(size => `${size}×${size}`);
        suggest.push(finding(
          `icons 缺少 ${joinZh(missing)} 尺寸`,
          `icons is missing the ${joinEn(missing)} size${missing.length > 1 ? 's' : ''}`,
          `现在缺 ${joinZh(sizes)} 的图标：${missing.map(size => `${size}×${size} ${ICON_USES[size].zh}`).join('，')}。在 icons 里补上对应的图片路径。`,
          `Missing ${joinEn(sizes)}: ${missing.map(size => `${size}×${size} ${ICON_USES[size].en}`).join('; ')}. Add the matching image paths under icons.`
        ));
      } else {
        pass.push(finding(
          'icons 已包含 16、48、128 三种尺寸',
          'icons includes all three sizes: 16, 48, 128',
          '三种常用尺寸都有图片路径。',
          'All three common sizes have image paths.'
        ));
      }
    }

    // --- permissions ---
    let permissionsOk = true;
    let permissionNames = [];
    if (has(data, 'permissions')) {
      if (!Array.isArray(data.permissions)) {
        permissionsOk = false;
        must.push(finding(
          'permissions 应该是数组',
          'permissions should be an array',
          `现在写的是 ${showValue(data.permissions)}。permissions 要写成字符串数组，例如 ["storage", "tabs"]。`,
          `It’s currently ${showValue(data.permissions)}. permissions should be an array of strings, for example ["storage", "tabs"].`
        ));
      } else {
        const bad = data.permissions.filter(item => typeof item !== 'string');
        if (bad.length > 0) {
          permissionsOk = false;
          must.push(finding(
            'permissions 里有非字符串的项',
            'permissions contains non-string entries',
            `有 ${bad.length} 项不是字符串：${joinZh(bad.map(showValue))}。每项都要是用双引号包起来的权限名。`,
            `${bad.length} ${bad.length === 1 ? 'entry isn’t a string' : 'entries aren’t strings'}: ${joinEn(bad.map(showValue))}. Each entry should be a permission name in double quotes.`
          ));
        }
        permissionNames = data.permissions.filter(item => typeof item === 'string');
      }
    }
    const highReview = [];
    for (const name of permissionNames) {
      const candidate = name.trim();
      if (HIGH_REVIEW.includes(candidate) && !highReview.includes(candidate)) highReview.push(candidate);
    }
    for (const name of highReview) {
      suggest.push(finding(
        `高审查权限：${name}`,
        `High-review permission: ${name}`,
        `permissions 里声明了 ${name}。这类权限审核更严，请在后台的权限用途说明里逐条写清：哪项功能要用它、为什么没有更窄的替代、会接触哪些数据、数据是否会离开浏览器。`,
        `permissions declares ${name}. Permissions like this get closer review: in your permission notes, explain item by item which feature needs it, why nothing narrower works, what data it can reach, and whether any data leaves the browser.`
      ));
    }
    if (permissionsOk && highReview.length === 0) {
      pass.push(finding(
        'permissions 里没有高审查权限',
        'No high-review permissions in permissions',
        permissionNames.length
          ? '声明的权限都不在常见的高审查名单里。'
          : '没有声明 permissions（或为空）；如果本来就不需要权限，这样最好。',
        permissionNames.length
          ? 'None of the declared permissions are on the common high-review list.'
          : 'No permissions are declared (or the list is empty) — ideal if the extension truly needs none.'
      ));
    }

    // --- host_permissions ---
    let hostOk = true;
    let hostNames = [];
    if (has(data, 'host_permissions')) {
      if (!Array.isArray(data.host_permissions)) {
        hostOk = false;
        must.push(finding(
          'host_permissions 应该是数组',
          'host_permissions should be an array',
          `现在写的是 ${showValue(data.host_permissions)}。host_permissions 要写成匹配模式数组，例如 ["https://example.com/*"]。`,
          `It’s currently ${showValue(data.host_permissions)}. host_permissions should be an array of match patterns, for example ["https://example.com/*"].`
        ));
      } else {
        const bad = data.host_permissions.filter(item => typeof item !== 'string');
        if (bad.length > 0) {
          hostOk = false;
          must.push(finding(
            'host_permissions 里有非字符串的项',
            'host_permissions contains non-string entries',
            `有 ${bad.length} 项不是字符串：${joinZh(bad.map(showValue))}。每个匹配模式都要用双引号包起来。`,
            `${bad.length} ${bad.length === 1 ? 'entry isn’t a string' : 'entries aren’t strings'}: ${joinEn(bad.map(showValue))}. Each match pattern should be in double quotes.`
          ));
        }
        hostNames = data.host_permissions.filter(item => typeof item === 'string');
      }
    }
    const broadHost = broadMatches(hostNames);
    if (broadHost.length > 0) {
      suggest.push(finding(
        'host_permissions 范围过大',
        'host_permissions is too broad',
        `用到了全站通配：${joinZh(broadHost)}。这等于向所有网站要访问权限，审核会重点看，用户安装时也会看到「读取和更改所有网站上的数据」。能缩到具体域名就写具体域名，比如 https://example.com/*；确实需要全站，也要在用途说明里讲清楚。`,
        `It uses site-wide wildcards: ${joinEn(broadHost)}. That asks for access to every site, which draws review scrutiny and shows users “Read and change all your data on all websites” at install. Narrow it to specific domains where you can, like https://example.com/*, and explain it in your permission notes if you truly need every site.`
      ));
    }
    if (hostOk && broadHost.length === 0) {
      pass.push(finding(
        'host_permissions 没有使用全站通配',
        'host_permissions has no site-wide wildcard',
        hostNames.length
          ? '声明的站点范围都是具体匹配，不是全站通配。'
          : '没有声明 host_permissions（或为空），不需要额外的主机访问权限。',
        hostNames.length
          ? 'The declared host patterns are specific matches, not site-wide wildcards.'
          : 'No host_permissions are declared (or the list is empty), so no extra host access is requested.'
      ));
    }

    // --- content_scripts.matches ---
    let contentOk = true;
    const broadContent = [];
    if (has(data, 'content_scripts')) {
      if (!Array.isArray(data.content_scripts)) {
        contentOk = false;
        must.push(finding(
          'content_scripts 应该是数组',
          'content_scripts should be an array',
          `现在写的是 ${showValue(data.content_scripts)}。content_scripts 要写成数组，每一项描述一组注入脚本。`,
          `It’s currently ${showValue(data.content_scripts)}. content_scripts should be an array, with one entry describing each set of injected scripts.`
        ));
      } else {
        data.content_scripts.forEach((entry, index) => {
          const n = index + 1;
          if (!isObject(entry)) {
            contentOk = false;
            must.push(finding(
              `content_scripts 第 ${n} 项应该是对象`,
              `content_scripts entry ${n} should be an object`,
              `现在写的是 ${showValue(entry)}。每一项要用花括号包住 matches、js 等字段。`,
              `It’s currently ${showValue(entry)}. Each entry should wrap its fields — matches, js, and so on — in curly braces.`
            ));
            return;
          }
          if (!has(entry, 'matches')) return;
          if (!Array.isArray(entry.matches)) {
            contentOk = false;
            must.push(finding(
              `content_scripts 第 ${n} 项的 matches 应该是数组`,
              `content_scripts entry ${n}: matches should be an array`,
              `现在写的是 ${showValue(entry.matches)}。matches 要写成字符串数组，例如 ["https://example.com/*"]。`,
              `It’s currently ${showValue(entry.matches)}. matches should be an array of strings, for example ["https://example.com/*"].`
            ));
            return;
          }
          const bad = entry.matches.filter(item => typeof item !== 'string');
          if (bad.length > 0) {
            contentOk = false;
            must.push(finding(
              `content_scripts 第 ${n} 项的 matches 里有非字符串的项`,
              `content_scripts entry ${n}: matches contains non-string entries`,
              `有 ${bad.length} 项不是字符串：${joinZh(bad.map(showValue))}。每个匹配模式都要用双引号包起来。`,
              `${bad.length} ${bad.length === 1 ? 'entry isn’t a string' : 'entries aren’t strings'}: ${joinEn(bad.map(showValue))}. Each match pattern should be in double quotes.`
            ));
          }
          const broad = broadMatches(entry.matches.filter(item => typeof item === 'string'));
          if (broad.length > 0) broadContent.push({ n, patterns: broad });
        });
      }
    }
    for (const { n, patterns } of broadContent) {
      suggest.push(finding(
        `content_scripts 匹配范围过大（第 ${n} 项）`,
        `content_scripts match range is too broad (entry ${n})`,
        `第 ${n} 项的 matches 用到了全站通配：${joinZh(patterns)}。这意味着脚本会注入到所有网站，审核会重点看；能缩到具体域名就缩，比如 https://example.com/*。`,
        `Entry ${n}’s matches uses site-wide wildcards: ${joinEn(patterns)}. That means the script gets injected into every site, which draws review scrutiny. Narrow it to specific domains where you can, like https://example.com/*.`
      ));
    }
    if (contentOk && broadContent.length === 0) {
      pass.push(finding(
        'content_scripts.matches 没有使用全站通配',
        'content_scripts.matches has no site-wide wildcard',
        has(data, 'content_scripts') && Array.isArray(data.content_scripts) && data.content_scripts.length > 0
          ? '声明的匹配范围都是具体的，没有注入所有网站。'
          : '没有声明 content_scripts，不需要向网页注入脚本。',
        has(data, 'content_scripts') && Array.isArray(data.content_scripts) && data.content_scripts.length > 0
          ? 'The declared match patterns are specific; nothing is injected into every site.'
          : 'No content_scripts are declared, so nothing is injected into web pages.'
      ));
    }

    // --- action ---
    if (!has(data, 'action') || data.action === null) {
      suggest.push(finding(
        '没有声明 action',
        'action isn’t declared',
        '没有 action，扩展就不会在浏览器工具栏显示图标，用户也点不出弹窗。纯后台运行的扩展可以忽略这一条；如果想要工具栏入口，加上 action（比如 default_popup、default_title 和图标）。',
        'Without action, the extension shows no toolbar icon and users get no popup to click. Background-only extensions can ignore this; if you want a toolbar entry point, add action (for example default_popup, default_title, and icons).'
      ));
    } else if (!isObject(data.action)) {
      must.push(finding(
        'action 应该是对象',
        'action should be an object',
        `现在写的是 ${showValue(data.action)}。action 要写成对象，例如 { "default_title": "打开", "default_popup": "popup.html" }。`,
        `It’s currently ${showValue(data.action)}. action should be an object, for example { "default_title": "Open", "default_popup": "popup.html" }.`
      ));
    } else {
      pass.push(finding(
        '已声明 action',
        'action is declared',
        '扩展有工具栏入口的声明。',
        'The extension declares a toolbar entry point.'
      ));
    }

    let tone = 'good';
    let verdict;
    if (must.length > 0) {
      tone = 'bad';
      verdict = pair(
        `先别提交：有 ${must.length} 项要先改`,
        `Not ready to submit: ${must.length} ${must.length === 1 ? 'thing' : 'things'} to fix first`
      );
    } else if (suggest.length > 0) {
      tone = 'warn';
      verdict = pair(
        `结构检查通过，还有 ${suggest.length} 条建议看看`,
        `Structure checks passed — ${suggest.length} ${suggest.length === 1 ? 'suggestion' : 'suggestions'} to look at`
      );
    } else {
      verdict = pair('全部通过：manifest.json 的结构检查没问题', 'All clear: every manifest.json structure check passed');
    }

    return {
      kind: 'checked',
      tone,
      verdict,
      groups: { must, suggest, manual: MANUAL_ITEMS, pass }
    };
  }

  function announcement(report) {
    const { must, suggest, manual, pass } = report.groups;
    if (report.kind === 'empty') {
      return pair(
        '检查完成：还没有内容，先粘贴 manifest.json 或选一个文件。',
        'Check complete: nothing to check yet — paste manifest.json or choose a file first.'
      );
    }
    if (report.kind === 'unreadable') {
      return pair(
        `检查完成：manifest.json 读不出来，有 ${must.length} 项要先改。`,
        `Check complete: manifest.json couldn’t be read — ${must.length} to fix first.`
      );
    }
    return pair(
      `检查完成：要先改 ${must.length} 项，建议改 ${suggest.length} 项，手动检查 ${manual.length} 项，通过 ${pass.length} 项。`,
      `Check complete: ${must.length} to fix first, ${suggest.length} suggested, ${manual.length} to check by hand, ${pass.length} passed.`
    );
  }

  // ---------- Rendering ----------

  const reportBody = document.querySelector('#report-body');
  const reportStatus = document.querySelector('#report-status');
  const reportSection = document.querySelector('#report');
  const inputStatus = document.querySelector('#input-status');
  let statusTimer = 0;

  function renderEmptyState() {
    const box = el('div', 'report-empty');
    const icon = el('span', 'report-empty-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5V3.5A1.5 1.5 0 0 1 10.5 2h3A1.5 1.5 0 0 1 15 3.5v1"/><path d="m9 12.5 2.2 2.2 4-4.4"/></svg>';
    const copy = el('div', 'report-empty-copy');
    copy.append(
      el('p', 'report-empty-title', pick(pair('还没有检查结果。', 'No results yet.'))),
      el('p', 'report-empty-text', pick(pair(
        '把 manifest.json 粘进上面的输入框（或点「载入示例」），再点「检查」。',
        'Paste manifest.json into the box above (or press “Load sample”), then press “Check”.'
      )))
    );
    box.append(icon, copy);
    return box;
  }

  function renderGroup(group, items) {
    const section = el('section', `result-group group-${group.key}`);
    const headingId = `group-${group.key}-title`;
    section.setAttribute('aria-labelledby', headingId);

    const head = el('div', 'group-head');
    const icon = el('span', 'group-icon', group.icon);
    icon.setAttribute('aria-hidden', 'true');
    const heading = el('h3', null, pick(pair(group.zh, group.en)));
    heading.id = headingId;
    const count = el('span', `group-count${items.length === 0 ? ' is-zero' : ''}`, String(items.length));
    count.append(el('span', 'sr-only', isEnglish() ? (items.length === 1 ? ' item' : ' items') : ' 项'));
    head.append(icon, heading, count);
    section.append(head);

    section.append(el('p', 'group-note', pick(group.note)));

    if (items.length === 0) {
      section.append(el('p', 'group-empty', pick(group.empty)));
      return section;
    }

    const list = el('ul', 'findings');
    items.forEach((item, index) => {
      const row = el('li', `finding finding-${group.key}`);
      const mark = el('span', 'finding-mark', group.key === 'manual' ? String(index + 1) : group.icon);
      mark.setAttribute('aria-hidden', 'true');
      const body = el('div', 'finding-body');
      body.append(el('p', 'finding-title', pick(item.title)));
      if (item.detail) body.append(el('p', 'finding-detail', pick(item.detail)));
      row.append(mark, body);
      list.append(row);
    });
    section.append(list);
    return section;
  }

  function updateReportStatus() {
    window.clearTimeout(statusTimer);
    reportStatus.textContent = '';
    if (!state.report || !state.announced) return;
    const message = pick(announcement(state.report));
    statusTimer = window.setTimeout(() => { reportStatus.textContent = message; }, 60);
  }

  function renderReport() {
    reportBody.textContent = '';
    if (!state.report) {
      reportBody.append(renderEmptyState());
      updateReportStatus();
      return;
    }
    const report = state.report;
    const result = el('div', 'report-result');
    const verdict = el('p', `verdict verdict-${report.tone}`);
    const dot = el('span', 'verdict-dot');
    dot.setAttribute('aria-hidden', 'true');
    verdict.append(dot, el('span', null, pick(report.verdict)));
    result.append(verdict);

    const grid = el('div', 'report-grid');
    for (const group of GROUPS) grid.append(renderGroup(group, report.groups[group.key] || []));
    result.append(grid);
    reportBody.append(result);
    updateReportStatus();
  }

  function renderInputStatus() {
    inputStatus.textContent = state.inputStatus ? pick(state.inputStatus) : '';
  }

  function setInputStatus(zh, en) {
    state.inputStatus = zh == null ? null : pair(zh, en);
    renderInputStatus();
  }

  // ---------- Language switch ----------

  function applyLanguage(language) {
    const english = language === 'en';
    state.lang = english ? 'en' : 'zh-CN';
    document.documentElement.lang = state.lang;
    for (const { node, zh, en } of text) {
      if (english) node.textContent = en;
      else node.replaceChildren(...zh);
    }
    for (const { node, zh, en } of labels) node.setAttribute('aria-label', english ? en : zh);
    for (const { node, zh, en } of metas) node.setAttribute('content', english ? en : zh);
    for (const { node, zh, en } of placeholders) node.setAttribute('placeholder', english ? en : zh);
    titleSpace.data = english ? ' ' : '';
    for (const button of languages.children) {
      button.setAttribute('aria-pressed', String(button.dataset.language === state.lang));
    }
    renderReport();
    renderInputStatus();
  }

  for (const button of languages.children) {
    button.addEventListener('click', () => {
      if (button.dataset.language !== state.lang) applyLanguage(button.dataset.language);
    });
  }

  // ---------- Sample, input and events ----------

  const SAMPLE = {
    manifest_version: 3,
    name: 'Bay Tabs — A tidy shelf for the tabs you keep open',
    version: '1.2.0',
    description: 'Move the tabs you want to keep onto one tidy shelf, then close the rest. No account, no sync, no tracking.',
    icons: {
      '16': 'icons/icon-16.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png'
    },
    action: {
      default_title: 'Bay Tabs',
      default_popup: 'popup/popup.html',
      default_icon: {
        '16': 'icons/icon-16.png',
        '48': 'icons/icon-48.png',
        '128': 'icons/icon-128.png'
      }
    },
    background: { service_worker: 'background.js' },
    permissions: ['storage', 'tabs'],
    options_page: 'options/options.html'
  };
  const SAMPLE_TEXT = JSON.stringify(SAMPLE, null, 2);

  const form = document.querySelector('#check-form');
  const textarea = document.querySelector('#manifest-input');
  const fileInput = document.querySelector('#manifest-file');
  const pickFile = document.querySelector('#pick-file');
  const loadSample = document.querySelector('#load-sample');
  const clearInput = document.querySelector('#clear-input');

  function runCheck() {
    state.report = checkManifest(textarea.value);
    state.announced = true;
    renderReport();
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reportSection.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    setInputStatus(null);
    runCheck();
  });

  textarea.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }
  });

  loadSample.addEventListener('click', () => {
    textarea.value = SAMPLE_TEXT;
    fileInput.value = '';
    runCheck();
    setInputStatus(
      '已载入虚构示例（Bay Tabs，并非真实扩展）并完成检查。',
      'Loaded the fictional Bay Tabs sample (not a real extension) and ran the check.'
    );
  });

  clearInput.addEventListener('click', () => {
    textarea.value = '';
    fileInput.value = '';
    state.report = null;
    state.announced = false;
    renderReport();
    setInputStatus('已清空输入框，可以贴一份新的 manifest.json 了。', 'Cleared. Paste a new manifest.json whenever you’re ready.');
    textarea.focus();
  });

  pickFile.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const content = await file.text();
      textarea.value = content;
      state.report = null;
      state.announced = false;
      renderReport();
      setInputStatus(`已读入 ${file.name}。点「检查」开始。`, `Loaded ${file.name}. Press “Check” to start.`);
    } catch (error) {
      state.report = null;
      state.announced = false;
      renderReport();
      setInputStatus('这个文件读不出来。请确认它是 UTF-8 编码的文本文件（.json）。', 'Couldn’t read that file. Make sure it’s a UTF-8 text file (.json).');
    } finally {
      fileInput.value = '';
    }
  });

  // ---------- Init ----------

  languages.hidden = false;
  renderReport();
  renderInputStatus();
})();
