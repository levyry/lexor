import { Codicon } from './Codicon';

export type AppViewMode = 'explorer' | 'challenges';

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
    return (
        <div className="h-8 bg-[#2d2d2d] flex items-center px-4 gap-3 text-xs border-b border-[#1e1e1e] shadow-sm z-10 shrink-0">
            <a
                href="/"
                className="font-bold text-white tracking-wide mr-1 text-sm select-none cursor-pointer hover:text-gray-200 transition-colors no-underline"
                title="Combinator Explorer"
            >
                Combinator Explorer
            </a>

            <div className="flex items-center bg-[#1e1e1e] border border-[#444] rounded overflow-hidden">
                <button
                    type="button"
                    onClick={() => onChangeView('explorer')}
                    className={`px-3 py-1 transition-colors cursor-pointer ${
                        activeView === 'explorer'
                            ? 'bg-[#3c3c3c] text-white'
                            : 'text-gray-400 hover:text-gray-200'
                    }`}
                >
                    Explorer
                </button>
                <button
                    type="button"
                    onClick={() => onChangeView('challenges')}
                    className={`px-3 py-1 border-l border-[#444] transition-colors cursor-pointer ${
                        activeView === 'challenges'
                            ? 'bg-[#3c3c3c] text-white'
                            : 'text-gray-400 hover:text-gray-200'
                    }`}
                >
                    Challenges
                </button>
            </div>

            {activeView === 'explorer' && (
                <button
                    onClick={onAddWorksheet}
                    className="bg-[#333] hover:bg-[#444] px-3 py-1 rounded text-white border border-[#555] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                    <Codicon name="add" className="text-gray-400" />
                    New Worksheet
                </button>
            )}

            <button
                onClick={onOpenGuide}
                className="bg-[#333] hover:bg-[#444] px-3 py-1 rounded text-white border border-[#555] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
                Guide
            </button>
        </div>
    );
};