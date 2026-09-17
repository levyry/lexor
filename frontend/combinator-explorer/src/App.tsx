import { useEffect, useRef } from 'preact/hooks';
import { GoldenLayout, LayoutConfig } from 'golden-layout';
import 'golden-layout/dist/css/goldenlayout-base.css';
import 'golden-layout/dist/css/themes/goldenlayout-dark-theme.css';
import init from './wasm/lexor_api.js';
import { defaultLayoutConfig } from './config/layoutConfig';

const LAYOUT_STORAGE_KEY = 'lexor-layout-storage';

export function App() {
    const containerRef = useRef<HTMLDivElement>(null);
    const layoutRef = useRef<GoldenLayout | null>(null);

    useEffect(() => { init(); }, []);

    useEffect(() => {
        if (!containerRef.current) return;
        const layout = new GoldenLayout(containerRef.current);

        let configToLoad: LayoutConfig = defaultLayoutConfig;
        const savedLayout = localStorage.getItem(LAYOUT_STORAGE_KEY);

        if (savedLayout) {
            try {
                configToLoad = LayoutConfig.fromResolved(JSON.parse(savedLayout));
            } catch (e) {
                console.warn('Failed to parse saved layout configuration', e);
            }
        }

        try {
            layout.loadLayout(configToLoad);
        } catch (e) {
            console.error('Failed to load saved layout, falling back to default.', e);
            localStorage.removeItem(LAYOUT_STORAGE_KEY);
            layout.loadLayout(defaultLayoutConfig);
        }

        layoutRef.current = layout;

        const handleResize = () => layout.updateRootSize();
        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            layout.destroy();
        };
    }, []);

    return (
        <div className="flex flex-col w-screen h-screen bg-[#1e1e1e] overflow-hidden">
            <div ref={containerRef} className="flex-1 w-full relative min-h-0" />
        </div>
    );
}
