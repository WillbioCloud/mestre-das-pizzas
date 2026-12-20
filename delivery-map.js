// O CEP preenche o formulário. Só a confirmação do pino anexa coordenadas ao pedido.
export function initDeliveryMap(app) {
    const byId = id => document.getElementById(id);
    const modal = byId('map-modal');
    const status = byId('map-status');
    const locate = byId('locate');
    const cep = byId('cust-cep');
    const street = byId('cust-street');
    const district = byId('cust-district');
    const city = byId('cust-city');
    const message = byId('location-msg');
    const postalCode = () => cep.value.replace(/\D/g, '');
    const cepCache = new Map();
    const points = new Map();
    let map, lastPoint, lookup = 0, revision = 0, pending = '', applied = '';
    let gpsTimer;
    let resetting = false;

    async function json(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6500);
        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) throw new Error('Consulta indisponível');
            return await response.json();
        } finally {
            clearTimeout(timer);
        }
    }

    function cepStatus(text, icon = 'search') {
        byId('cep-message').textContent = text;
        byId('cep-status-icon').innerHTML = `<i data-lucide="${icon}" width="18"></i>`;
        window.lucide?.createIcons();
    }

    async function fillAddress() {
        const code = postalCode();
        if (code.length !== 8 || code === applied || code === pending) return;
        const version = revision;
        pending = code;
        cepStatus('Consultando CEP…', 'loader');
        try {
            const data = cepCache.get(code) || await json(`https://viacep.com.br/ws/${code}/json/`);
            if (version !== revision) return;
            if (data.erro) {
                cepStatus('CEP não encontrado. Confira ou preencha o endereço.', 'alert-circle');
                return;
            }
            cepCache.set(code, data);
            applied = code;
            street.value = data.logradouro || '';
            district.value = data.bairro || '';
            city.value = [data.localidade, data.uf].filter(Boolean).join(' - ');
            app.calculateDeliveryFee();
            cepStatus('Confira o endereço e preencha os campos restantes.', 'check-circle');
        } catch {
            if (version === revision) cepStatus('Consulta indisponível. Preencha o endereço manualmente.', 'alert-circle');
        } finally {
            if (pending === code) pending = '';
        }
    }

    for (const input of [cep, street, district]) {
        input.addEventListener('input', () => {
            revision++;
            pending = '';
            if (input === cep) {
                applied = '';
                lastPoint = null;
                app.currentLocationLink = null;
                message.classList.add('hidden');
                cepStatus('');
                fillAddress();
            } else {
                applied = postalCode();
                byId('cep-message').textContent = '';
            }
        });
    }
    cep.addEventListener('blur', fillAddress);

    // Invalida respostas tardias após fechar, trocar a fonte ou mover o mapa.
    function cancel() {
        lookup++;
        clearTimeout(gpsTimer);
        locate.disabled = false;
    }

    function place(point, zoom, text) {
        cancel();
        map.setView(point, zoom, { animate: false });
        lastPoint = { center: map.getCenter(), zoom, code: postalCode() };
        status.textContent = text;
    }

    async function centerByCep(code) {
        const request = ++lookup;
        status.textContent = 'Localizando o CEP… Você já pode mover o mapa.';
        try {
            // ViaCEP não retorna coordenadas. Enviamos somente os oito dígitos.
            const data = await json(`https://brasilapi.com.br/api/cep/v2/${code}`);
            const coords = data.location?.coordinates;
            const point = [parseFloat(coords?.latitude), parseFloat(coords?.longitude)];
            if (!point.every(Number.isFinite)) throw new Error('Sem coordenadas');
            points.set(code, point);
            if (request === lookup && modal.open) place(point, 16, 'Posição aproximada do CEP. Confira o pino.');
        } catch {
            if (request === lookup) status.textContent = 'CEP sem posição disponível. Ajuste o mapa ou use o GPS.';
        }
    }

    function gps(precise) {
        cancel();
        if (!window.isSecureContext || !navigator.geolocation) {
            status.textContent = 'Localização indisponível neste navegador. Ajuste o mapa manualmente.';
            return;
        }
        const request = lookup;
        const failure = ({ code }) => {
            if (request !== lookup || !modal.open) return;
            cancel();
            status.textContent = ({
                1: 'Localização bloqueada. Libere nas permissões do navegador ou ajuste o mapa.',
                3: 'Tempo esgotado. Tente o GPS novamente ou ajuste o mapa.'
            })[code] || 'Posição indisponível. Ajuste o mapa ou tente novamente.';
        };
        locate.disabled = true;
        status.textContent = 'Buscando posição… Você já pode mover o mapa.';
        // A espera pela permissão pode durar mais que o timeout da API.
        gpsTimer = setTimeout(() => failure({code: 3}), 15000);
        navigator.geolocation.getCurrentPosition(({coords}) => {
            if (request !== lookup || !modal.open) return;
            place([coords.latitude, coords.longitude], 17, 'Posição aproximada. Confira o pino antes de confirmar.');
        }, failure, {
            enableHighAccuracy: precise,
            maximumAge: precise ? 0 : 60000,
            timeout: precise ? 12000 : 6000
        });
    }

    function open() {
        if (!window.L) {
            message.textContent = 'Mapa indisponível. Use o CEP ou preencha o endereço.';
            message.classList.remove('hidden');
            return;
        }
        modal.showModal();
        cancel();
        const code = postalCode();
        const saved = lastPoint?.code === code && lastPoint;
        const point = points.get(code);
        const center = saved?.center || point || [-17.74, -48.62];
        const zoom = saved?.zoom || (point ? 16 : 15);
        if (!map) {
            const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
            map = L.map('map-container', { zoomControl: false, zoomAnimation: motion,
                fadeAnimation: motion, inertia: motion }).setView(center, zoom);
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© OpenStreetMap'
            }).addTo(map);
            map.on('movestart', () => {
                cancel();
                status.textContent = 'Confira a posição do pino.';
                modal.querySelector('.center-pin').classList.add('map-moving');
            });
            map.on('moveend', () => {
                modal.querySelector('.center-pin').classList.remove('map-moving');
                if (modal.open && !resetting) lastPoint = { center: map.getCenter(), zoom: map.getZoom(), code: postalCode() };
            });
            new ResizeObserver(() => {
                if (modal.open) map.invalidateSize({ animate: false });
            }).observe(byId('map-container'));
        } else {
            resetting = true;
            map.invalidateSize({ animate: false });
            map.setView(center, zoom, { animate: false });
            resetting = false;
        }
        if (saved) status.textContent = 'Última posição no mapa. Confira o pino.';
        else if (point) place(point, zoom, 'Posição aproximada do CEP. Confira o pino.');
        else if (code.length === 8) centerByCep(code);
        else gps(false);
    }

    async function confirm() {
        if (!map) return;
        map.stop();
        const center = map.getCenter();
        const {lat, lng} = center;
        lastPoint = { center, zoom: map.getZoom(), code: postalCode() };
        app.currentLocationLink = `https://maps.google.com/?q=${lat},${lng}&z=19`;
        message.textContent = 'Local selecionado. Confira o endereço.';
        message.classList.remove('hidden');
        modal.close();
        const version = ++revision;
        pending = '';
        byId('cep-message').textContent = '';
        try {
            const data = await json(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
            if (version !== revision || modal.open) return;
            const a = data.address;
            if (!a) return;
            if (a.road) street.value = a.road;
            if (a.suburb || a.neighbourhood) district.value = a.suburb || a.neighbourhood;
            const town = a.city || a.town || a.village || a.municipality;
            if (town) city.value = [town, a.state].filter(Boolean).join(' - ');
            if (a.postcode) cep.value = a.postcode;
            applied = postalCode();
            lastPoint.code = applied;
            app.calculateDeliveryFee();
        } catch {
            if (version === revision) message.textContent = 'Pino salvo. Preencha o endereço manualmente.';
        }
    }

    modal.addEventListener('close', () => { if (!modal.open) cancel(); });
    locate.addEventListener('click', () => gps(true));
    return { open, confirm, close: () => modal.close() };
}
