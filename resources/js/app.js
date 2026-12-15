/**
 * SJP Custom Responsive Select Enhancer
 * Mengganti tampilan dropdown bawaan OS/browser (termasuk popup full-screen Android)
 * menjadi dropdown kustom responsif yang modern, ringan, dan 100% sinkron dengan Livewire 4.
 */
(() => {
    const TRIGGER_ATTR = 'data-sjp-select-trigger';
    const ENHANCED_ATTR = 'data-sjp-select-enhanced';

    /** @type {WeakMap<HTMLSelectElement, { trigger: HTMLButtonElement, label: HTMLSpanElement, chevron: SVGElement }>} */
    const registry = new WeakMap();
    /** @type {Set<HTMLSelectElement>} */
    const trackedSelects = new Set();

    let activeSelect = null;
    let activePanel = null;
    let activeSearchInput = null;
    let activeIndex = -1;
    let activeOptionsSignature = '';
    let rafSyncScheduled = false;

    function getOptionsSignature(select) {
        return Array.from(select.options)
            .map((o) => `${o.value}|${o.textContent.trim()}|${o.disabled ? 1 : 0}|${o.selected ? 1 : 0}`)
            .join(';;');
    }

    const CHEVRON_SVG = `<svg class="sjp-select-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M6 8l4 4 4-4"/></svg>`;
    const CHECK_SVG = `<svg class="sjp-select-check" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M5 10.5l3.2 3.2L15 7"/></svg>`;
    const SEARCH_SVG = `<svg class="sjp-select-search-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17 17l-3.8-3.8m1.3-4.2a5.5 5.5 0 11-11 0 5.5 5.5 0 0111 0z"/></svg>`;

    function shouldEnhance(select) {
        if (!(select instanceof HTMLSelectElement)) return false;
        if (select.multiple || select.size > 1) return false;
        if (select.hasAttribute('data-native-select')) return false;
        if (select.closest('[data-flux-select]')) return false;
        return true;
    }

    function copyLayoutClasses(select, trigger) {
        const classes = Array.from(select.classList);
        const keepPrefixes = ['w-', 'sm:w-', 'md:w-', 'lg:w-', 'xl:w-', 'min-w-', 'max-w-', 'flex-', 'col-span-', 'sm:col-span-', 'md:col-span-', 'lg:col-span-', 'mt-', 'mb-', 'my-', 'shrink-'];
        const kept = classes.filter((cls) => keepPrefixes.some((p) => cls.startsWith(p)));
        const nextClasses = ['sjp-select-trigger', ...kept];
        if (!kept.some((c) => c.startsWith('w-'))) {
            nextClasses.push('w-full');
        }
        const nextClassName = nextClasses.join(' ');
        if (trigger.className !== nextClassName) {
            trigger.className = nextClassName;
        }
    }

    function ensureNativeHidden(select) {
        if (!select.classList.contains('sjp-select-native')) {
            select.classList.add('sjp-select-native');
        }
        if (select.getAttribute(ENHANCED_ATTR) !== 'true') {
            select.setAttribute(ENHANCED_ATTR, 'true');
        }
        if (select.tabIndex !== -1) {
            select.tabIndex = -1;
        }
        if (select.getAttribute('aria-hidden') !== 'true') {
            select.setAttribute('aria-hidden', 'true');
        }
    }

    function getSelectedText(select) {
        const opt = select.options[select.selectedIndex];
        return opt ? opt.textContent.trim() : '';
    }

    function isPlaceholderSelected(select) {
        const opt = select.options[select.selectedIndex];
        if (!opt) return true;
        return opt.value === '' && opt.index === 0;
    }

    function syncTrigger(select) {
        const entry = registry.get(select);
        if (!entry) return;

        const text = getSelectedText(select) || 'Pilih opsi...';
        entry.label.textContent = text;
        entry.label.classList.toggle('sjp-select-placeholder', isPlaceholderSelected(select));

        const disabled = select.disabled;
        entry.trigger.disabled = disabled;
        entry.trigger.classList.toggle('is-disabled', disabled);
        entry.trigger.setAttribute('aria-expanded', activeSelect === select ? 'true' : 'false');
        entry.trigger.classList.toggle('is-open', activeSelect === select);
    }

    function enhanceSelect(select) {
        if (!shouldEnhance(select)) return;

        if (registry.has(select)) {
            const entry = registry.get(select);
            ensureNativeHidden(select);
            // Pastikan tombol masih ada tepat setelah select setelah morph Livewire
            if (entry.trigger.previousElementSibling !== select && select.parentNode) {
                select.insertAdjacentElement('afterend', entry.trigger);
            }
            copyLayoutClasses(select, entry.trigger);
            syncTrigger(select);
            return;
        }

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.setAttribute(TRIGGER_ATTR, 'true');
        trigger.setAttribute('aria-haspopup', 'listbox');
        trigger.setAttribute('aria-expanded', 'false');
        copyLayoutClasses(select, trigger);

        const label = document.createElement('span');
        label.className = 'sjp-select-label';
        trigger.appendChild(label);

        const chevronWrap = document.createElement('span');
        chevronWrap.className = 'sjp-select-chevron-wrap';
        chevronWrap.innerHTML = CHEVRON_SVG;
        const chevron = chevronWrap.firstElementChild;
        trigger.appendChild(chevronWrap);

        ensureNativeHidden(select);

        select.insertAdjacentElement('afterend', trigger);

        registry.set(select, { trigger, label, chevron });
        trackedSelects.add(select);
        syncTrigger(select);

        trigger.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (select.disabled) return;
            if (activeSelect === select) {
                closePanel();
            } else {
                openPanel(select);
            }
        });

        trigger.addEventListener('keydown', (e) => {
            if (select.disabled) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (activeSelect !== select) {
                    openPanel(select);
                }
            }
        });

        select.addEventListener('change', () => syncTrigger(select));
    }

    function closePanel(restoreFocus = false) {
        const prevSelect = activeSelect;
        if (activePanel) {
            activePanel.remove();
            activePanel = null;
        }
        activeSelect = null;
        activeSearchInput = null;
        activeIndex = -1;
        activeOptionsSignature = '';

        if (prevSelect) {
            syncTrigger(prevSelect);
            if (restoreFocus) {
                registry.get(prevSelect)?.trigger.focus();
            }
        }
    }

    function positionPanel(select, panel) {
        const entry = registry.get(select);
        if (!entry) return;

        const rect = entry.trigger.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const margin = 12;

        const width = Math.min(Math.max(rect.width, 200), vw - margin * 2);
        let left = rect.left;
        if (left + width > vw - margin) {
            left = Math.max(margin, vw - margin - width);
        }
        if (left < margin) {
            left = margin;
        }

        const spaceBelow = vh - rect.bottom - margin;
        const spaceAbove = rect.top - margin;
        const openAbove = spaceBelow < 210 && spaceAbove > spaceBelow;

        panel.style.width = `${width}px`;
        panel.style.left = `${left}px`;

        if (openAbove) {
            const maxH = Math.max(140, Math.min(280, spaceAbove - 6, vh * 0.48));
            panel.style.top = 'auto';
            panel.style.bottom = `${vh - rect.top + 6}px`;
            panel.style.maxHeight = `${maxH}px`;
            panel.classList.add('is-above');
        } else {
            const maxH = Math.max(140, Math.min(280, spaceBelow - 6, vh * 0.48));
            panel.style.bottom = 'auto';
            panel.style.top = `${rect.bottom + 6}px`;
            panel.style.maxHeight = `${maxH}px`;
            panel.classList.remove('is-above');
        }
    }

    function buildOptionList(select, listEl, query = '') {
        listEl.innerHTML = '';
        const q = query.trim().toLowerCase();
        const selectedVal = select.value;
        let visibleCount = 0;

        const addOptionBtn = (opt) => {
            const text = opt.textContent.trim();
            if (q && !text.toLowerCase().includes(q)) return;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'sjp-select-option';
            btn.setAttribute('role', 'option');
            btn.dataset.value = opt.value;

            const isSelected = opt.value === selectedVal && opt.selected;
            if (isSelected) {
                btn.classList.add('is-selected');
                btn.setAttribute('aria-selected', 'true');
            }
            if (opt.disabled) {
                btn.disabled = true;
                btn.classList.add('is-disabled');
            }

            const span = document.createElement('span');
            span.className = 'sjp-select-option-text';
            span.textContent = text;
            btn.appendChild(span);

            if (isSelected) {
                const iconWrap = document.createElement('span');
                iconWrap.className = 'sjp-select-check-wrap';
                iconWrap.innerHTML = CHECK_SVG;
                btn.appendChild(iconWrap);
            }

            btn.addEventListener('mousedown', (e) => {
                // Cegah perpindahan fokus yang menggeser layout sebelum click selesai
                e.preventDefault();
            });

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (opt.disabled) return;
                selectOption(select, opt.value);
            });

            listEl.appendChild(btn);
            visibleCount++;
        };

        Array.from(select.children).forEach((child) => {
            if (child.tagName === 'OPTGROUP') {
                const groupOpts = Array.from(child.children).filter(
                    (o) => !q || o.textContent.trim().toLowerCase().includes(q)
                );
                if (groupOpts.length === 0) return;

                const header = document.createElement('div');
                header.className = 'sjp-select-group-label';
                header.textContent = child.label;
                listEl.appendChild(header);

                groupOpts.forEach(addOptionBtn);
            } else if (child.tagName === 'OPTION') {
                addOptionBtn(child);
            }
        });

        if (visibleCount === 0) {
            const empty = document.createElement('div');
            empty.className = 'sjp-select-empty';
            empty.textContent = 'Pilihan tidak ditemukan';
            listEl.appendChild(empty);
        }
    }

    function selectOption(select, value) {
        const changed = select.value !== value;
        select.value = value;
        syncTrigger(select);
        closePanel(true);

        if (changed) {
            select.dispatchEvent(new Event('input', { bubbles: true }));
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    function openPanel(select) {
        closePanel();
        activeSelect = select;
        syncTrigger(select);

        const panel = document.createElement('div');
        panel.className = 'sjp-select-menu';
        panel.setAttribute('role', 'listbox');

        // Tampilkan kotak pencarian otomatis bila opsi >= 8 (mis. daftar lab / prodi / dosen)
        const totalOptions = select.options.length;
        const listEl = document.createElement('div');
        listEl.className = 'sjp-select-options';

        if (totalOptions >= 8) {
            const searchBox = document.createElement('div');
            searchBox.className = 'sjp-select-search';
            searchBox.innerHTML = SEARCH_SVG;

            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'sjp-select-search-input';
            input.placeholder = 'Cari pilihan...';
            input.setAttribute('autocomplete', 'off');
            input.addEventListener('input', () => {
                activeIndex = -1;
                buildOptionList(select, listEl, input.value);
            });
            input.addEventListener('keydown', handlePanelKeydown);

            searchBox.appendChild(input);
            panel.appendChild(searchBox);
            activeSearchInput = input;
        }

        buildOptionList(select, listEl);
        activeOptionsSignature = getOptionsSignature(select);
        panel.appendChild(listEl);

        document.body.appendChild(panel);
        activePanel = panel;
        positionPanel(select, panel);

        requestAnimationFrame(() => {
            panel.classList.add('is-visible');
            const selectedEl = listEl.querySelector('.sjp-select-option.is-selected');
            if (selectedEl) {
                selectedEl.scrollIntoView({ block: 'nearest' });
            }
            if (activeSearchInput && window.innerWidth >= 768) {
                activeSearchInput.focus();
            }
        });
    }

    function handlePanelKeydown(e) {
        if (!activePanel || !activeSelect) return;

        const options = Array.from(activePanel.querySelectorAll('.sjp-select-option:not(:disabled)'));
        if (e.key === 'Escape') {
            e.preventDefault();
            closePanel(true);
            return;
        }
        if (options.length === 0) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeIndex = (activeIndex + 1) % options.length;
            highlightOption(options, activeIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeIndex = (activeIndex - 1 + options.length) % options.length;
            highlightOption(options, activeIndex);
        } else if (e.key === 'Enter' && activeIndex >= 0 && options[activeIndex]) {
            e.preventDefault();
            options[activeIndex].click();
        }
    }

    function highlightOption(options, idx) {
        options.forEach((el, i) => el.classList.toggle('is-active', i === idx));
        if (options[idx]) {
            options[idx].scrollIntoView({ block: 'nearest' });
        }
    }

    function scanAndSyncAll() {
        // Bersihkan tombol yatim jika select sudah dihapus Livewire (mis. modal ditutup)
        trackedSelects.forEach((select) => {
            if (!document.body.contains(select)) {
                const entry = registry.get(select);
                if (entry) entry.trigger.remove();
                registry.delete(select);
                trackedSelects.delete(select);
                if (activeSelect === select) {
                    closePanel();
                }
            }
        });

        // Bersihkan tombol duplikat/yatim yang tidak lagi berpasangan langsung dengan select-nya
        document.querySelectorAll(`button[${TRIGGER_ATTR}="true"]`).forEach((btn) => {
            const prev = btn.previousElementSibling;
            if (!(prev instanceof HTMLSelectElement) || registry.get(prev)?.trigger !== btn) {
                btn.remove();
            }
        });

        document.querySelectorAll('select').forEach(enhanceSelect);

        // Jika dropdown sedang terbuka, HANYA bangun ulang daftar opsi bila isi <option> benar-benar berubah
        if (activeSelect && activePanel) {
            const currentSig = getOptionsSignature(activeSelect);
            if (currentSig !== activeOptionsSignature) {
                activeOptionsSignature = currentSig;
                const listEl = activePanel.querySelector('.sjp-select-options');
                if (listEl) {
                    buildOptionList(activeSelect, listEl, activeSearchInput ? activeSearchInput.value : '');
                    positionPanel(activeSelect, activePanel);
                }
            }
        }
    }

    function scheduleSync() {
        if (rafSyncScheduled) return;
        rafSyncScheduled = true;
        requestAnimationFrame(() => {
            rafSyncScheduled = false;
            scanAndSyncAll();
        });
    }

    document.addEventListener('click', (e) => {
        if (!activePanel || !activeSelect) return;
        const entry = registry.get(activeSelect);
        if (activePanel.contains(e.target) || (entry && entry.trigger.contains(e.target))) {
            return;
        }
        closePanel();
    });

    document.addEventListener('keydown', (e) => {
        if (!activePanel) return;
        if (document.activeElement === activeSearchInput) return;
        handlePanelKeydown(e);
    });

    window.addEventListener('resize', () => {
        if (activeSelect && activePanel) {
            positionPanel(activeSelect, activePanel);
        }
    });

    window.addEventListener(
        'scroll',
        (e) => {
            if (!activePanel || !activeSelect) return;
            if (activePanel.contains(e.target)) return;
            const entry = registry.get(activeSelect);
            if (!entry) return;
            const rect = entry.trigger.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > window.innerHeight) {
                closePanel();
                return;
            }
            positionPanel(activeSelect, activePanel);
        },
        true
    );

    const init = () => {
        scanAndSyncAll();

        const isOwnUiNode = (node) => {
            if (!(node instanceof Element)) return false;
            return (
                node.classList.contains('sjp-select-menu') ||
                node.hasAttribute(TRIGGER_ATTR) ||
                Boolean(node.closest('.sjp-select-menu')) ||
                Boolean(node.closest(`[${TRIGGER_ATTR}="true"]`))
            );
        };

        const observer = new MutationObserver((mutations) => {
            let needsSync = false;
            for (const m of mutations) {
                if (isOwnUiNode(m.target)) {
                    continue;
                }
                if (m.type === 'childList' && m.target === document.body) {
                    const changedNodes = [...m.addedNodes, ...m.removedNodes];
                    if (changedNodes.length > 0 && changedNodes.every(isOwnUiNode)) {
                        continue;
                    }
                }
                // Jika Livewire morph menghapus class sjp-select-native dari <select>, pasang ulang seketika
                if (m.type === 'attributes' && m.attributeName === 'class' && m.target instanceof HTMLSelectElement) {
                    if (registry.has(m.target) && !m.target.classList.contains('sjp-select-native')) {
                        ensureNativeHidden(m.target);
                        continue;
                    }
                    if (registry.has(m.target) && m.target.classList.contains('sjp-select-native')) {
                        continue;
                    }
                }
                needsSync = true;
                break;
            }
            if (needsSync) {
                scheduleSync();
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['disabled', 'selected', 'class'],
        });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    document.addEventListener('livewire:navigated', scheduleSync);
    document.addEventListener('livewire:init', () => {
        if (window.Livewire && typeof window.Livewire.hook === 'function') {
            window.Livewire.hook('morph.updated', ({ el }) => {
                if (el instanceof HTMLSelectElement && registry.has(el)) {
                    ensureNativeHidden(el);
                }
                scheduleSync();
            });
            window.Livewire.hook('commit', ({ succeed }) => {
                succeed(() => scheduleSync());
            });
        }
    });
})();
