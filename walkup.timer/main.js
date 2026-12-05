/*!
 * 岛仔插件：计时器（毛玻璃圆环）
 * 插件作者：WalkUp
 * 基于岛仔插件模板，沿用原 MIT 许可：
 * Copyright (c) 2026 小唐的Token and Daozai contributors
 *
 * 宿主每次调用都会从头运行本文件，只有返回的 storage 会被记住。
 * refresh 负责计算计时状态和界面，action 负责按钮与输入框的操作。
 */

const STEP = 300; // 一次 ±5 分钟
const MIN_SECONDS = 60; // 最短 1 分钟
const MAX_SECONDS = 86400; // 最长 24 小时

function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
}

function toNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

// 剩余时间：不足一小时显示 12:34，超过一小时显示 1:02:03
function clock(seconds) {
    const total = Math.max(0, Math.round(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = h > 0 && m < 10 ? '0' + m : String(m);
    const ss = s < 10 ? '0' + s : String(s);
    return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
}

function defaultSeconds(settings) {
    const key = settings ? settings.default_minutes : undefined;
    const minutes = clamp(toNumber(key, 30), 1, 1440);
    return clamp(Math.round(minutes * 60), MIN_SECONDS, MAX_SECONDS);
}

function pluginTitle(settings) {
    const raw = String((settings && settings.title) || '').trim();
    return raw ? raw.slice(0, 40) : '计时器';
}

function soundOn(settings) {
    return String(settings && settings.sound) !== 'false';
}

// 把上次保存的 storage 还原成当前状态；运行中按 endAt 重算剩余秒数
function readState(settings, storage, nowMs) {
    const fallback = defaultSeconds(settings);
    const raw = storage && typeof storage === 'object' ? storage : null;
    const state = {
        total: fallback,
        remain: fallback,
        running: false,
        endAt: 0,
        alerted: false,
        started: false,
        base: fallback
    };
    if (raw) {
        state.total = clamp(Math.round(toNumber(raw.total, fallback)), MIN_SECONDS, MAX_SECONDS);
        state.remain = clamp(Math.round(toNumber(raw.remain, state.total)), 0, MAX_SECONDS);
        state.running = raw.running === true;
        state.endAt = Math.max(0, Math.round(toNumber(raw.endAt, 0)));
        state.alerted = raw.alerted === true;
        state.started = raw.started === true;
        state.base = Math.round(toNumber(raw.base, fallback));
    }
    // 还没开始计时时，跟着「默认时长」的设置走
    if (!state.started && state.base !== fallback) {
        state.total = fallback;
        state.remain = fallback;
        state.base = fallback;
        state.alerted = false;
    }
    if (state.running) {
        if (state.endAt > nowMs) {
            state.remain = Math.round((state.endAt - nowMs) / 1000);
        } else {
            state.running = false;
            state.endAt = 0;
            state.remain = 0;
        }
        state.started = true;
    }
    return state;
}

function saveState(state) {
    return {
        v: 1,
        base: state.base,
        total: state.total,
        remain: state.remain,
        running: state.running,
        endAt: state.running ? state.endAt : 0,
        alerted: state.alerted,
        started: state.started
    };
}

// 常用时长：文字、分钟
const PRESETS = [
    ['5分', 5], ['10分', 10], ['15分', 15], ['20分', 20], ['30分', 30],
    ['45分', 45], ['60分', 60], ['1时30', 90], ['2时', 120], ['3时', 180]
];

// 时长输入：30 / 1.30 / 1.30.15，分隔符可用 . , ， 、 - + ／ / ： : 或空格
function parseDuration(text) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return null;
    const cleaned = raw.replace(/[。．]/g, '.').replace(/[，,、\-+＋／/：:\s]+/g, '.');
    const parts = cleaned.split('.').filter(function (p) { return p !== ''; });
    if (!parts.length || parts.length > 3) return null;
    const nums = [];
    for (const p of parts) {
        if (!/^[0-9]{1,6}$/.test(p)) return null;
        nums.push(parseInt(p, 10));
    }
    let total = 0;
    if (nums.length === 1) total = nums[0] * 60;
    else if (nums.length === 2) total = nums[0] * 3600 + nums[1] * 60;
    else total = nums[0] * 3600 + nums[1] * 60 + nums[2];
    return total > 0 ? total : null;
}

function detailCanvas(view) {
    const nodes = [];
    const cx = 193;
    const cy = 124;
    const radius = 40;

    // 左上角：常用时间（铺满整行，右上角的时／分／秒 已由输入框取代）
    for (let i = 0; i < PRESETS.length; i++) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const x = 12 + col * 74;
        const y = 2 + row * 32;
        nodes.push({
            rect: [x, y, 68, 28],
            r: 14,
            stroke: '#FFFFFF2E',
            width: 1,
            hit: { action: 'pre_' + PRESETS[i][1] },
            hover: { fill: '#FFFFFF1F', hint: '设为 ' + PRESETS[i][0] }
        });
        nodes.push({ text: PRESETS[i][0], at: [x + 34, y + 19], size: 10, align: 'center', color: '$text' });
    }

    // 两侧 ±5 分钟按钮：细描边小圆，和圆环拉开距离
    nodes.push({
        circle: [89, cy, 18],
        stroke: '#FFFFFF3D',
        width: 1.5,
        hit: { action: 'minus' },
        hover: { fill: '#FFFFFF1F', hint: '减 5 分钟' }
    });
    nodes.push({ text: '-5', at: [89, cy + 5], size: 14, weight: 600, align: 'center', color: '$text' });
    nodes.push({
        circle: [297, cy, 18],
        stroke: '#FFFFFF3D',
        width: 1.5,
        hit: { action: 'plus' },
        hover: { fill: '#FFFFFF1F', hint: '加 5 分钟' }
    });
    nodes.push({ text: '+5', at: [297, cy + 5], size: 14, weight: 600, align: 'center', color: '$text' });

    // 圆环：只有底槽和进度弧
    nodes.push({ arc: { c: [cx, cy], r: radius, start: -90, sweep: 359.99 }, stroke: '#FFFFFF2E', width: 8, cap: 'round' });
    nodes.push({ arc: { c: [cx, cy], r: radius, start: -90, sweep: view.sweep }, stroke: '$accent', width: 8, cap: 'round', glow: true });

    // 环内读数（字号随字符数变化，保证 H:MM:SS 也不出环）
    const timeSize = view.glyphs >= 8 ? 13 : view.glyphs >= 7 ? 15 : 20;
    nodes.push({
        text: view.timeText,
        at: [cx, cy + Math.round(timeSize * 0.36)],
        size: timeSize,
        weight: 600,
        align: 'center',
        color: '$text',
        roll: view.mode === 'run',
        id: 'time'
    });

    // 重置：放在圆环右下方、+5 左下方的空档里
    nodes.push({
        circle: [257, 174, 15],
        stroke: '#FFFFFF33',
        width: 1.5,
        hit: { action: 'reset' },
        hover: { fill: '#FFFFFF1F', hint: '回到默认时长' }
    });
    nodes.push({ text: '重置', at: [257, 177], size: 9, align: 'center', color: '$muted' });

    // 下排：输入框外框（虚影由宿主画，外框留足上下余量，文字怎么落都在框里）+ 开始按钮
    const actionLabel = view.mode === 'run' ? '暂停' : view.mode === 'pause' ? '继续' : view.mode === 'done' ? '重新开始' : '开始';
    nodes.push({ rect: [26, 196, 224, 38], r: 19, stroke: '#FFFFFF33', width: 1 });
    nodes.push({
        rect: [262, 198, 99, 32],
        r: 16,
        fill: '$accent',
        hit: { action: 'toggle' },
        hover: { opacity: 0.85, hint: actionLabel }
    });
    nodes.push({ text: actionLabel, at: [311, 219], size: 13, weight: 600, align: 'center', color: '#FFFFFF' });

    return { height: 244, nodes: nodes };
}

// 粗略估算文字宽度，用来把常驻胶囊压到刚好放得下
function textWidth(text, size) {
    let total = 0;
    for (const ch of String(text)) {
        total += ch.charCodeAt(0) > 255 ? size : size * 0.6;
    }
    return Math.round(total);
}

function pinnedCanvas(view) {
    const size = 10;
    const sample = view.mode === 'run' ? '00:00:00' : String(view.timeText);
    const width = clamp(17 + textWidth(sample, size) + 3, 46, 120);
    // 常驻小岛：底环 + 进度弧 + 读数
    const nodes = [
        { arc: { c: [8, 11], r: 6, start: -90, sweep: 359.99 }, stroke: '#FFFFFF33', width: 2.2, cap: 'round' },
        { arc: { c: [8, 11], r: 6, start: -90, sweep: view.sweep }, stroke: '$accent', width: 2.2, cap: 'round' },
        { text: view.timeText, at: [17, 15], size: size, weight: 600, color: '$text', roll: view.mode === 'run', id: 'ptime' }
    ];
    return { width: width, height: 22, nodes: nodes };
}

function build(settings, state, nowMs) {
    const title = pluginTitle(settings);
    const finished = state.started && !state.running && state.remain <= 0;
    const mode = finished ? 'done' : state.running ? 'run' : state.started ? 'pause' : 'idle';
    const done = clamp(1 - state.remain / Math.max(1, state.total), 0, 1);

    // 到点：按设置决定是否提醒（岛仔用系统通知声）
    let notice = null;
    if (finished && !state.alerted) {
        state.alerted = true;
        if (soundOn(settings)) {
            notice = {
                id: 'finish-' + Math.floor(nowMs / 1000),
                title: (title + ' 时间到').slice(0, 40),
                body: ('已计时 ' + clock(state.total) + '，该休息一下了。').slice(0, 120)
            };
        }
    }

    // 运行中用宿主的实时绑定，每秒刷新读数与圆环，不依赖 refreshSeconds
    const binds = {};
    let timeText = '';
    let sweep = 0;
    if (state.running) {
        const targetAt = Math.max(1, Math.floor(state.endAt / 1000));
        const startAt = Math.max(1, targetAt - Math.round(state.total));
        binds.t = { countdown: { target_at: targetAt, format: 'HH:mm:ss' } };
        binds.p = { progress: [startAt, targetAt] };
        timeText = '{t}';
        sweep = { bind: 'p', map: [0, 360] };
    } else {
        timeText = finished ? '已结束' : clock(state.remain);
        sweep = Math.round(done * 3600) / 10;
    }

    const view = {
        mode: mode,
        timeText: timeText,
        sweep: sweep,
        done: done,
        total: Math.round(state.total),
        glyphs: state.running ? 8 : String(timeText).length
    };

    const status = {
        state: finished ? 'succeeded' : state.running ? 'running' : state.started ? 'paused' : 'idle',
        label: finished ? '已完成' : state.running ? '计时中' : state.started ? '已暂停' : '待开始',
        summary: finished
            ? '共 ' + Math.round(state.total / 60) + ' 分钟，计时结束'
            : '共 ' + Math.round(state.total / 60) + ' 分钟 · 剩余 ' + clock(state.remain),
        progress_pct: Math.round(done * 100)
    };
    if (finished) {
        status.alert = soundOn(settings) ? '时间到，已按设置播放提示音' : '时间到（提示音已关闭）';
    }

    // 画布内输入框：canvasFields 只给位置，真正的输入框要由 status.fields 提供
    status.fields = [{ key: 'minutes', label: '时长', max: 12 }];
    status.actions = [{ id: 'set', label: '确定' }];

    const detail = detailCanvas(view);
    if (Object.keys(binds).length > 0) detail.binds = binds;

    const out = {
        status: status,
        canvas: detail,
        storage: saveState(state)
    };
    // 只在倒数进行中才占用岛上的位置
    if (state.running) {
        const pinned = pinnedCanvas(view);
        if (Object.keys(binds).length > 0) pinned.binds = binds;
        out.pinned = { canvas: pinned };
        out.next_refresh_at = Math.max(Math.floor(nowMs / 1000) + MIN_SECONDS, Math.floor(state.endAt / 1000));
    }
    if (notice) out.notice = notice;
    return out;
}


function refresh(input) {
    const settings = (input && input.settings) || {};
    const nowMs = toNumber(input && input.now, Date.now());
    const state = readState(settings, input && input.storage, nowMs);
    return build(settings, state, nowMs);
}

// 在当前时长上加减 delta 秒；正在计时就同步顺延或提前结束点
function shiftDuration(state, nowMs, delta) {
    if (!delta) return;
    if (state.running) {
        let nextEnd = state.endAt + delta * 1000;
        const floor = nowMs + MIN_SECONDS * 1000;
        const ceil = nowMs + MAX_SECONDS * 1000;
        if (nextEnd < floor) nextEnd = floor;
        if (nextEnd > ceil) nextEnd = ceil;
        state.endAt = nextEnd;
        state.remain = Math.round((nextEnd - nowMs) / 1000);
        state.total = clamp(state.total + delta, MIN_SECONDS, MAX_SECONDS);
        if (state.remain > state.total) state.total = state.remain;
    } else {
        const fresh = !state.started || state.remain <= 0;
        state.remain = clamp(state.remain + delta, MIN_SECONDS, MAX_SECONDS);
        if (fresh) {
            state.total = state.remain;
            state.started = false;
            state.alerted = false;
        } else if (state.remain > state.total) {
            state.total = state.remain;
        }
    }
}

function action(input) {
    const settings = (input && input.settings) || {};
    const nowMs = toNumber(input && input.now, Date.now());
    const state = readState(settings, input && input.storage, nowMs);
    const act = (input && input.action) || {};
    const id = String(act.id || '');
    const form = act.form || {};

    if (id === 'minus' || id === 'plus') {
        shiftDuration(state, nowMs, id === 'plus' ? STEP : -STEP);
    } else if (id.indexOf('pre_') === 0) {
        // 常用时长：直接把这个时长设为新的目标，正在计时就按时长重新倒数
        const seconds = clamp(Math.round(toNumber(id.slice(4), 0) * 60), MIN_SECONDS, MAX_SECONDS);
        if (seconds > 0) {
            state.total = seconds;
            state.remain = seconds;
            state.alerted = false;
            if (state.running) {
                state.endAt = nowMs + seconds * 1000;
            } else {
                state.started = false;
            }
        }
    } else if (id === 'toggle') {
        if (state.running) {
            state.remain = clamp(Math.round((state.endAt - nowMs) / 1000), 0, MAX_SECONDS);
            state.running = false;
            state.endAt = 0;
        } else {
            if (state.remain <= 0) {
                state.total = defaultSeconds(settings);
                state.remain = state.total;
                state.base = state.total;
            }
            if (!state.started) state.total = state.remain;
            state.endAt = nowMs + state.remain * 1000;
            state.running = true;
            state.started = true;
            state.alerted = false;
        }
    } else if (id === 'reset') {
        const fresh = defaultSeconds(settings);
        state.total = fresh;
        state.remain = fresh;
        state.base = fresh;
        state.running = false;
        state.endAt = 0;
        state.alerted = false;
        state.started = false;
    } else if (id === 'set') {
        const seconds = parseDuration(form.minutes);
        if (seconds) {
            const value = clamp(seconds, MIN_SECONDS, MAX_SECONDS);
            state.total = value;
            state.remain = value;
            state.endAt = nowMs + value * 1000;
            state.running = true;
            state.started = true;
            state.alerted = false;
        }
    }

    return build(settings, state, nowMs);
}

