import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GoldenLayout, LayoutConfig } from 'golden-layout';
import 'golden-layout/dist/css/goldenlayout-base.css';
import 'golden-layout/dist/css/themes/goldenlayout-dark-theme.css';
import init from './wasm/lexor_api.js';
import { useStore } from './store';
import { defaultLayoutConfig } from './config/layoutConfig';
import { TopBar, AppViewMode } from './components/TopBar';
import { IntroModal } from './components/IntroModal';
import { EduView } from './edu/EduView';
import { WorksheetPanel } from './panels/WorksheetPanel';
import { AstGraphPanel } from './panels/AstGraphPanel';
import { PathsGraphPanel } from './panels/PathsGraphPanel';
import { ConverterPanel } from './panels/ConverterPanel';
import { openPanelRight } from './utils/layoutUtils';

const LAYOUT_KEY = 'lexor-layout-storage';

export function App() {
    const containerRef = useRef<HTMLDivElement>(null);
    const layoutRef = useRef<GoldenLayout | null>(null);
    const [isGuideOpen, setIsGuideOpen] = useState(false);
    const [activeView, setActiveView] = useState<AppViewMode>('explorer');

    useEffect(() => { init(); }, []);

    useEffect(() => {
        if (!containerRef.current) return;
        const layout = new GoldenLayout(containerRef.current);

        layout.registerComponentFactoryFunction('Worksheet', (container) => {
            const sourceId = (container.initialState as any)?.sourceId ?? 1;
            render(<WorksheetPanel sourceId={sourceId} layout={layout} container={container} />, container.element);
            container.on('destroy', () => {
                render(null, container.element);
                useStore.getState().removeSource(sourceId);
            });
        });

        const panels = { AstGraph: AstGraphPanel, PathsGraph: PathsGraphPanel, Converter: ConverterPanel };
        for (const [name, Component] of Object.entries(panels)) {
            layout.registerComponentFactoryFunction(name, (container) => {
                const state = container.initialState as any;
                const Comp = Component as any;
                render(
                    <Comp sourceId={state?.sourceId ?? 1} panelId={state?.panelId ?? Math.random().toString(36).slice(2)} />,
                    container.element
                );
                container.on('destroy', () => render(null, container.element));
            });
        }

        let config: LayoutConfig = defaultLayoutConfig;
        try {
            const saved = localStorage.getItem(LAYOUT_KEY);
            if (saved) config = LayoutConfig.fromResolved(JSON.parse(saved));
            layout.loadLayout(config);
        } catch {
            localStorage.removeItem(LAYOUT_KEY);
            layout.loadLayout(defaultLayoutConfig);
        }

        layoutRef.current = layout;
        layout.on('stateChanged', () => {
            if (layout.isInitialised) {
                localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout.saveLayout()));
            }
        });

        const onResize = () => layout.updateRootSize();
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            layout.destroy();
        };
    }, []);

    useEffect(() => {
        if (activeView === 'explorer') {
            requestAnimationFrame(() => layoutRef.current?.updateRootSize());
        }
    }, [activeView]);

    const openWorksheet = (skiInput?: string, title?: string) => {
        const id = useStore.getState().addSource();
        if (skiInput !== undefined) {
            useStore.getState().updateSource(id, { skiInput });
            useStore.getState().evaluate(id);
        }
        setActiveView('explorer');
        requestAnimationFrame(() => {
            if (!layoutRef.current) return;
            layoutRef.current.updateRootSize();
            openPanelRight(layoutRef.current, 'Worksheet', { sourceId: id }, title ? `${title} (#${id})` : `Worksheet #${id}`);
        });
    };

    return (
        <div className="flex flex-col w-screen h-screen bg-[#1e1e1e] overflow-hidden">
            <TopBar
                activeView={activeView}
                onChangeView={setActiveView}
                onAddWorksheet={() => openWorksheet()}
                onOpenGuide={() => setIsGuideOpen(true)}
            />
            <div
                ref={containerRef}
                className={activeView === 'explorer' ? 'flex-1 w-full relative min-h-0' : 'hidden'}
            />
            {activeView === 'trainer' && <EduView onOpenInExplorer={openWorksheet} />}
            <IntroModal
                isOpen={isGuideOpen}
                onClose={() => setIsGuideOpen(false)}
                layoutRef={layoutRef}
                onAfterLoadExample={() => setActiveView('explorer')}
            />
        </div>
    );
}
