import { LayoutConfig } from 'golden-layout';

export const defaultLayoutConfig: LayoutConfig = {
    header: {
        popout: false,
    },
    root: {
        type: 'row',
        content: [
            {
                type: 'component',
                componentType: 'Worksheet',
                title: 'Worksheet #1',
                componentState: { sourceId: 1 }
            }
        ]
    }
};
