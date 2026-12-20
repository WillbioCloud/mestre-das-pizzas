// O vapor e o parallax só funcionam enquanto a abertura está visível.
export function initHeroMotion() {
    const hero = document.querySelector('.hero');
    const dish = hero.querySelector('.dish');
    const button = hero.querySelector('.motion-toggle');
    const canvas = dish.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let paused = false;
    let visible = true;
    let frame = 0;
    let lastDraw = 0;
    let elapsed = 0;
    let progress = 0;
    let target = 0;

    // Os fios se alargam e perdem opacidade ao subir. Cada um tem sua própria fase.
    function steam(time) {
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < 14; i++) {
            const phase = i * 2.4;
            const age = (time / (4.4 + i % 4 * .65) + i * .37) % 1;
            const y = 205 + Math.sin(phase) * 42 - age * 175;
            const x = 200 + Math.sin(i * 4) * 108 + Math.sin(time + phase) * 21;
            const sway = Math.cos(phase + time * .8) * 34;
            ctx.beginPath();
            ctx.moveTo(x, y + 40);
            ctx.bezierCurveTo(x + sway, y, x - sway * 1.6, y - 16, x + sway * .6, y - 86);
            ctx.lineWidth = 4 + age * 15;
            ctx.strokeStyle = 'rgba(255,249,228,' + (.26 * Math.sin(age * Math.PI)) + ')';
            ctx.stroke();
        }
    }

    function animate(now) {
        progress += (target - progress) * (1 - Math.exp(-Math.min(64, now - previous) / 85));
        previous = now;
        if (Math.abs(progress - target) < .0001) progress = target;
        if (progress !== rendered) {
            dish.style.setProperty('--scroll', progress.toFixed(4));
            rendered = progress;
        }
        if (now - lastDraw >= 32) {
            elapsed += Math.min(now - lastDraw, 80);
            steam(elapsed / 1000);
            lastDraw = now;
        }
        frame = requestAnimationFrame(animate);
    }

    let previous = 0;
    let rendered = -1;
    function measure() {
        target = Math.min(1, Math.max(0, window.scrollY / (hero.offsetHeight || 1)));
    }

    function sync() {
        cancelAnimationFrame(frame);
        const disabled = reduced.matches || paused;
        button.hidden = reduced.matches;
        hero.classList.toggle('still', disabled);
        button.setAttribute('aria-label', paused ? 'Ativar animações' : 'Pausar animações');
        window.removeEventListener('scroll', measure);
        if (disabled || !visible || document.hidden) return;
        measure();
        window.addEventListener('scroll', measure, { passive: true });
        previous = lastDraw = performance.now();
        frame = requestAnimationFrame(animate);
    }

    button.addEventListener('click', () => {
        paused = !paused;
        sync();
    });
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', measure);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        sync();
    }).observe(hero);
    sync();
}
