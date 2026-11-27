import { Codicon } from './Codicon';

export type AppViewMode = 'explorer' | 'trainer';

export const TopBar = ({
    activeView,
    onChangeView,
    onAddWorksheet,
    onOpenGuide,
}: {
    activeView: AppViewMode;
    onChangeView: (view: AppViewMode) => void;
    onAddWorksheet: () => void;
    onOpenGuide: () => void;
}) => {
    const tabCls = (mode: AppViewMode) =>
        `px-3 py-1 transition-colors cursor-pointer ${activeView === mode ? 'bg-[#3c3c3c] text-white' : 'text-gray-400 hover:text-gray-200'}`;

    return (
        <div className="h-8 bg-[#2d2d2d] flex items-center px-4 gap-3 text-xs border-b border-[#1e1e1e] shadow-sm z-10 shrink-0">
            <a
                href="/"
                className="font-bold text-white tracking-wide mr-1 text-sm select-none hover:text-gray-200 no-underline"
            >
                Combinator Explorer
            </a>

            <div className="flex items-center bg-[#1e1e1e] border border-[#444] rounded overflow-hidden">
                <button type="button" onClick={() => onChangeView('explorer')} className={tabCls('explorer')}>
                    Explorer
                </button>
                <button type="button" onClick={() => onChangeView('trainer')} className={`${tabCls('trainer')} border-l border-[#444]`}>
                    Trainer
                </button>
            </div>

            {activeView === 'explorer' && (
                <button
                    onClick={onAddWorksheet}
                    className="bg-[#333] hover:bg-[#444] px-3 py-1 rounded text-white border border-[#555] flex items-center gap-1.5 cursor-pointer"
                >
                    <Codicon name="add" className="text-gray-400" />
                    New Worksheet
                </button>
            )}

            <button
                onClick={onOpenGuide}
                className="bg-[#333] hover:bg-[#444] px-3 py-1 rounded text-white border border-[#555] cursor-pointer"
            >
                Guide
            </button>
        </div>
    );
};
