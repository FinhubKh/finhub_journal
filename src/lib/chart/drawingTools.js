/**
 * Drawing-tool catalog for the chart rail and flyout menus.
 * Overlay `name` values match KLineChart / custom overlay ids.
 */

export const DRAWING_TOOL_GROUPS = [
  {
    id: 'lines',
    label: 'Lines',
    icon: 'minus',
    sections: [
      {
        id: 'lines',
        label: 'LINES',
        tools: [
          { name: 'segment', label: 'Trend line', icon: 'trend' },
          { name: 'rayLine', label: 'Ray', icon: 'ray' },
          { name: 'straightLine', label: 'Extended line', icon: 'extended' },
          { name: 'horizontalStraightLine', label: 'Horizontal line', icon: 'hline' },
          { name: 'horizontalRayLine', label: 'Horizontal ray', icon: 'hray' },
          { name: 'verticalStraightLine', label: 'Vertical line', icon: 'vline' },
          { name: 'priceLine', label: 'Price line', icon: 'price' },
          { name: 'arrow', label: 'Arrow', icon: 'arrow' },
        ],
      },
      {
        id: 'channels',
        label: 'CHANNELS',
        tools: [
          { name: 'parallelStraightLine', label: 'Parallel channel', icon: 'channel' },
          { name: 'priceChannelLine', label: 'Price channel', icon: 'priceChannel' },
        ],
      },
    ],
  },
  {
    id: 'fib',
    label: 'Fibonacci',
    icon: 'ruler',
    sections: [
      {
        id: 'fib',
        label: 'FIBONACCI',
        tools: [
          { name: 'fibonacciLine', label: 'Fib retracement', icon: 'fib' },
          { name: 'fibExtension', label: 'Fib extension', icon: 'fibExt' },
        ],
      },
    ],
  },
  {
    id: 'shapes',
    label: 'Shapes',
    icon: 'square',
    sections: [
      {
        id: 'shapes',
        label: 'SHAPES',
        tools: [
          { name: 'rect', label: 'Rectangle', icon: 'rect' },
          { name: 'circle', label: 'Circle', icon: 'circle' },
          { name: 'ellipse', label: 'Ellipse', icon: 'ellipse' },
          { name: 'triangle', label: 'Triangle', icon: 'triangle' },
        ],
      },
    ],
  },
  {
    id: 'brush',
    label: 'Brush',
    icon: 'pencil',
    sections: [
      {
        id: 'brush',
        label: 'BRUSH',
        tools: [{ name: 'brush', label: 'Brush', icon: 'brush' }],
      },
    ],
  },
  {
    id: 'text',
    label: 'Annotation',
    icon: 'type',
    sections: [
      {
        id: 'text',
        label: 'ANNOTATION',
        tools: [
          { name: 'text', label: 'Text', icon: 'text' },
          { name: 'simpleAnnotation', label: 'Annotation', icon: 'annotation' },
          { name: 'simpleTag', label: 'Tag', icon: 'tag' },
        ],
      },
    ],
  },
  {
    id: 'measure',
    label: 'Position & measure',
    icon: 'measure',
    sections: [
      {
        id: 'position',
        label: 'POSITION',
        tools: [
          { name: 'longPosition', label: 'Long position', icon: 'long' },
          { name: 'shortPosition', label: 'Short position', icon: 'short' },
        ],
      },
      {
        id: 'measure',
        label: 'MEASURE',
        tools: [
          { name: 'priceRange', label: 'Price range', icon: 'priceRange' },
          { name: 'dateRange', label: 'Date range', icon: 'dateRange' },
          { name: 'measure', label: 'Measure', icon: 'measure' },
        ],
      },
    ],
  },
];

export function drawingToolsInGroup(group) {
  return (group?.sections || []).flatMap((section) => section.tools || []);
}

export function drawingGroupById(id) {
  return DRAWING_TOOL_GROUPS.find((group) => group.id === id) || null;
}

export function findDrawingTool(name) {
  for (const group of DRAWING_TOOL_GROUPS) {
    const tool = drawingToolsInGroup(group).find((item) => item.name === name);
    if (tool) return tool;
  }
  return null;
}
