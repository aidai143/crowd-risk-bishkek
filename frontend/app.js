const API = new URLSearchParams(location.search).get('api')
    || (location.protocol === 'file:'
        || (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '8000')
        ? 'http://127.0.0.1:8000' : '');

const HIGH = 70;
const MID = 40;

const ZONE_NAMES = { square: 'Площадь', stadium: 'Стадион', stop: 'Остановка', alley: 'Аллея' };
const FALLBACK_ZONES = {
    stadium: { baseline: 2.0, limit: 5.0 },
    square: { baseline: 1.0, limit: 4.0 },
    stop: { baseline: 1.0, limit: 3.5 },
    alley: { baseline: 0.3, limit: 3.0 },
};

const $ = id => document.getElementById(id);
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let crowdId = 'crowd3';
let cameras = [];
let currentCam = null;
let map = null;
const markers = {};
let chart = null;
let data = [];
let playTimer = null;

function level(risk) {
    if (risk >= HIGH) return { cls: 'high', text: 'Опасно' };
    if (risk >= MID) return { cls: 'mid', text: 'Внимание' };
    return { cls: 'low', text: 'Норма' };
}

const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function showError(msg) {
    $('error-box').textContent = msg;
    $('error-box').classList.toggle('hidden', !msg);
}

function setApiStatus(ok) {
    $('api-status').textContent = ok ? 'Сервер на связи' : 'Нет связи с сервером';
    $('api-status').className = `api-status ${ok ? 'ok' : 'fail'}`;
}

async function loadZones() {
    let zones = FALLBACK_ZONES;
    try {
        const res = await fetch(`${API}/api/zones`);
        if (!res.ok) throw new Error(res.status);
        zones = await res.json();
        setApiStatus(true);
    } catch {
        setApiStatus(false);
    }
    $('zone_type').innerHTML = Object.entries(zones).map(([key, z]) =>
        `<option value="${key}">${ZONE_NAMES[key] || key} (норма ${z.baseline}, предел ${z.limit} чел/м²)</option>`
    ).join('');
    $('zone_type').value = 'alley' in zones ? 'alley' : Object.keys(zones)[0];
}

async function loadData(seekToPeak = false) {
    stopPlayback();
    const params = new URLSearchParams({
        zone_type: $('zone_type').value,
        area_m2: $('area_m2').value,
        children: $('children').checked,
        window: $('window').value,
    });
    const btn = $('btn-load');
    btn.disabled = true;
    try {
        const res = await fetch(`${API}/api/risk/${crowdId}?${params}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.detail || `Ошибка сервера (${res.status})`);
        if (!Array.isArray(body) || !body.length) throw new Error('По этой камере нет данных');
        data = body;
        setApiStatus(true);
        showError('');
        renderSummary();
        renderChart();
        renderEvents();
        $('timeline').max = data.length - 1;

        if (seekToPeak) {
            let peakIdx = 0;
            data.forEach((d, idx) => {
                if (d.risk > data[peakIdx].risk) peakIdx = idx;
            });
            seek(peakIdx);
        } else {
            seek(data.length - 1);
        }
    } catch (e) {
        if (e instanceof TypeError) {
            setApiStatus(false);
            showError('Нет связи с сервером. Проверьте, что бэкенд запущен.');
        } else {
            showError(e.message);
        }
    } finally {
        btn.disabled = false;
    }
}

function renderSummary() {
    const peak = data.reduce((a, d) => (d.risk > a.risk ? d : a), data[0]);
    $('max-risk').textContent = `${peak.risk} на ${peak.t} с`;
    $('max-risk').className = `status-${level(peak.risk).cls}`;
    $('max-density').textContent = `${Math.max(...data.map(d => d.density)).toFixed(2)} чел/м²`;
    $('max-growth').textContent = `+${Math.round(Math.max(...data.map(d => d.growth)) * 100)}%`;
    const danger = data.filter(d => d.risk >= HIGH).length;
    $('danger-time').textContent = `${danger} с`;
    $('danger-time').className = danger ? 'status-high' : '';
}

function renderEvents() {
    const events = [];
    let prev = null;
    for (const d of data) {
        const l = level(d.risk);
        if (l.cls !== prev) events.push({ t: d.t, risk: d.risk, ...l });
        prev = l.cls;
    }
    const list = $('event-list');
    list.innerHTML = events.reverse().map(e =>
        `<li class="lvl-${e.cls}" data-t="${e.t}"><time>${fmtTime(e.t)}</time><span>${e.text}, риск ${e.risk}</span></li>`
    ).join('');
    list.querySelectorAll('li').forEach(li =>
        li.addEventListener('click', () => { stopPlayback(); seek(+li.dataset.t); }));
}

const bandsPlugin = {
    id: 'bands',
    beforeDraw(c) {
        const { ctx, chartArea: a, scales: { y } } = c;
        if (!a) return;
        const band = (from, to, color) => {
            ctx.fillStyle = color;
            ctx.fillRect(a.left, y.getPixelForValue(to), a.right - a.left, y.getPixelForValue(from) - y.getPixelForValue(to));
        };
        band(0, MID, 'rgba(16,185,129,0.06)');
        band(MID, HIGH, 'rgba(232,120,12,0.07)');
        band(HIGH, 100, 'rgba(224,30,30,0.09)');
    },
};

function renderChart() {
    const C = { muted: css('--muted'), grid: css('--chart-grid'), line2: css('--chart-line2'), red: css('--red') };
    if (chart) chart.destroy();
    chart = new Chart($('riskChart'), {
        type: 'line',
        data: {
            labels: data.map(d => `${d.t} с`),
            datasets: [
                { label: 'Риск', data: [], borderColor: C.red, backgroundColor: 'rgba(224,30,30,0.08)', fill: true, tension: 0.35, pointRadius: 0, borderWidth: 2, yAxisID: 'y' },
                { label: 'Плотность', data: [], borderColor: C.line2, borderDash: [4, 4], tension: 0.35, pointRadius: 0, borderWidth: 2, yAxisID: 'y1' },
            ],
        },
        options: {
            responsive: true, maintainAspectRatio: false, animation: false,
            interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: false } },
            scales: {
                x: { ticks: { color: C.muted, maxTicksLimit: 12 }, grid: { display: false } },
                y: { min: 0, max: 100, ticks: { color: C.muted, stepSize: 20 }, grid: { color: C.grid } },
                y1: {
                    min: 0, suggestedMax: Math.max(...data.map(d => d.density)) * 1.1,
                    position: 'right', ticks: { color: C.muted }, grid: { drawOnChartArea: false },
                },
            },
        },
        plugins: [bandsPlugin],
    });
}

function seek(i) {
    if (!data.length) return;
    const d = data[i];
    const lvl = level(d.risk);
    $('timeline').value = i;
    $('time-label').textContent = `${d.t} с`;
    $('overlay-time').textContent = fmtTime(d.t);
    $('overlay-risk').textContent = `Риск ${d.risk}`;
    $('overlay-risk').className = `overlay overlay-tr lvl-${lvl.cls}`;
    $('cur-risk').textContent = d.risk;
    $('cur-risk').className = `status-value status-${lvl.cls}`;
    $('cur-status').textContent = lvl.text;
    $('cur-status').className = `status-text status-${lvl.cls}`;
    $('status-panel').className = `panel status lvl-${lvl.cls}`;
    chart.data.datasets[0].data = data.slice(0, i + 1).map(d => d.risk);
    chart.data.datasets[1].data = data.slice(0, i + 1).map(d => d.density);
    chart.update();
}

function startPlayback() {
    if (!data.length) return;
    let i = +$('timeline').value;
    if (i >= data.length - 1) i = 0;
    $('btn-play').textContent = '❚❚';
    $('rec-dot').classList.add('on');
    if (!$('video').classList.contains('hidden')) $('video').play().catch(() => {});
    playTimer = setInterval(() => {
        seek(i);
        if (++i >= data.length) stopPlayback();
    }, 1000 / +$('speed').value);
}

function stopPlayback() {
    clearInterval(playTimer);
    playTimer = null;
    $('btn-play').textContent = '▶';
    $('rec-dot').classList.remove('on');
    $('video').pause();
}

function setVideoSource(src) {
    const v = $('video');
    v.src = src;
    v.classList.remove('hidden');
    $('no-signal').classList.add('hidden');
    v.play().catch(() => {});
}

$('video-file').addEventListener('change', e => {
    const f = e.target.files[0];
    if (f) setVideoSource(URL.createObjectURL(f));
});
$('btn-url').addEventListener('click', () => {
    const url = prompt('Адрес видеопотока (MP4 или HLS .m3u8):');
    if (url) setVideoSource(url.trim());
});
$('video').addEventListener('error', () => {
    if (!$('video').getAttribute('src')) return;
    $('video').classList.add('hidden');
    $('no-signal').classList.remove('hidden');
    showError('Не удалось открыть видео. Браузер не показывает RTSP напрямую: нужен MP4/HLS или прокси на бэкенде.');
});
$('btn-load').addEventListener('click', () => loadData());
$('btn-play').addEventListener('click', () => (playTimer ? stopPlayback() : startPlayback()));
$('speed').addEventListener('change', () => { if (playTimer) { stopPlayback(); startPlayback(); } });
$('timeline').addEventListener('input', e => { stopPlayback(); seek(+e.target.value); });
['zone_type', 'area_m2', 'window', 'children'].forEach(id => $(id).addEventListener('change', () => loadData()));
$('docs-link').href = `${API}/docs`;

const ZONE_SHORT = { square: 'Площадь', stadium: 'Стадион', stop: 'Остановка', alley: 'Аллея' };
const FALLBACK_CAMERAS = ['crowd1', 'crowd2', 'crowd3'].map((id, i) => ({
    id, name: `Камера ${i + 1}`, crowd_id: id, zone_type: 'alley', area_m2: 40, children: true, max_risk: null,
}));

async function loadCameras() {
    try {
        const res = await fetch(`${API}/api/cameras`);
        if (!res.ok) throw new Error(res.status);
        const list = await res.json();
        return list.length ? list : FALLBACK_CAMERAS;
    } catch {
        return FALLBACK_CAMERAS;
    }
}

function renderCamList() {
    $('cam-list').innerHTML = cameras.map(c => {
        const lvl = c.max_risk == null ? null : level(c.max_risk);
        return `<li><button class="cam-item" data-id="${c.id}">
            <span class="lvl-dot ${lvl ? 'lvl-' + lvl.cls : ''}"></span>
            <span class="cam-info"><b>${c.name}</b><small>${ZONE_SHORT[c.zone_type] || c.zone_type} · ${c.area_m2} м²</small></span>
            <span class="cam-risk ${lvl ? 'status-' + lvl.cls : ''}">${c.max_risk ?? '—'}</span>
        </button></li>`;
    }).join('');
    $('cam-list').querySelectorAll('.cam-item').forEach(btn =>
        btn.addEventListener('click', () => selectCamera(cameras.find(c => c.id === btn.dataset.id))));
}

function pinIcon(cam, active) {
    const cls = cam.max_risk == null ? 'low' : level(cam.max_risk).cls;
    return L.divIcon({
        className: '',
        html: `<div class="cam-pin pin-${cls}${active ? ' active' : ''}"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
    });
}

function initMap() {
    const withCoords = cameras.filter(c => c.lat != null && c.lng != null);
    if (typeof L === 'undefined' || !withCoords.length) {
        $('bishkek-map').classList.add('hidden');
        return;
    }
    map = L.map('bishkek-map', { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
        className: 'map-tiles',
    }).addTo(map);
    withCoords.forEach(cam => {
        markers[cam.id] = L.marker([cam.lat, cam.lng], { icon: pinIcon(cam, false) })
            .addTo(map)
            .bindTooltip(cam.name, { direction: 'top', offset: [0, -12], className: 'cam-tip' })
            .on('click', () => selectCamera(cam));
    });
    const bounds = L.latLngBounds(withCoords.map(c => [c.lat, c.lng]));
    map.fitBounds(bounds, { padding: [40, 40] });
    window.addEventListener('load', () => { map.invalidateSize(); map.fitBounds(bounds, { padding: [40, 40] }); });
}

function selectCamera(cam) {
    if (!cam) return;
    currentCam = cam;
    crowdId = cam.crowd_id;
    $('cam-name').textContent = cam.name;
    if ([...$('zone_type').options].some(o => o.value === cam.zone_type)) $('zone_type').value = cam.zone_type;
    $('area_m2').value = cam.area_m2;
    $('children').checked = Boolean(cam.children);
    $('window').value = 15;
    document.querySelectorAll('.cam-item').forEach(b => b.classList.toggle('active', b.dataset.id === cam.id));
    cameras.forEach(c => markers[c.id] && markers[c.id].setIcon(pinIcon(c, c.id === cam.id)));
    if (map && markers[cam.id] && !map.getBounds().pad(-0.1).contains(markers[cam.id].getLatLng())) map.panTo(markers[cam.id].getLatLng());
    const q = new URLSearchParams(location.search);
    q.set('cam', cam.id);
    history.replaceState(null, '', `?${q}`);
    loadData(true);
}

function applyUrlParams() {
    const q = new URLSearchParams(location.search);
    if (q.has('zone') && [...$('zone_type').options].some(o => o.value === q.get('zone'))) $('zone_type').value = q.get('zone');
    if (q.has('area')) $('area_m2').value = q.get('area');
    if (q.has('window')) $('window').value = q.get('window');
    if (q.has('children')) $('children').checked = q.get('children') !== '0';
}

(async () => {
    await loadZones();
    cameras = await loadCameras();
    renderCamList();
    initMap();
    const q = new URLSearchParams(location.search);
    const fromUrl = cameras.find(c => c.id === q.get('cam') || c.crowd_id === q.get('cam'));
    const overrides = ['zone', 'area', 'window', 'children'].some(k => q.has(k));
    selectCamera(fromUrl || cameras[0]);
    if (overrides) {
        applyUrlParams();
        loadData(true);
    }
})();
