import { describe, expect, it } from 'vitest';
import {
  DRAWING_TOOL_GROUPS,
  drawingGroupById,
  drawingToolsInGroup,
  findDrawingTool,
} from './drawingTools.js';

const EXISTING_TOOLS = [
  'segment', 'rayLine', 'straightLine', 'horizontalStraightLine', 'verticalStraightLine',
  'horizontalRayLine', 'priceLine', 'parallelStraightLine', 'priceChannelLine', 'arrow',
  'fibonacciLine', 'fibExtension',
  'rect', 'circle', 'ellipse', 'triangle',
  'brush',
  'text', 'simpleAnnotation', 'simpleTag',
  'longPosition', 'shortPosition', 'priceRange', 'dateRange', 'measure',
];

describe('DRAWING_TOOL_GROUPS', () => {
  it('keeps every drawing tool the chart already offered', () => {
    const names = DRAWING_TOOL_GROUPS.flatMap((g) => drawingToolsInGroup(g).map((t) => t.name));
    expect(names.sort()).toEqual([...EXISTING_TOOLS].sort());
  });

  it('splits the Lines flyout into LINES and CHANNELS', () => {
    const lines = drawingGroupById('lines');
    expect(lines.sections.map((s) => s.label)).toEqual(['LINES', 'CHANNELS']);
    expect(lines.sections[0].tools.map((t) => t.label)).toEqual([
      'Trend line', 'Ray', 'Extended line', 'Horizontal line', 'Horizontal ray',
      'Vertical line', 'Price line', 'Arrow',
    ]);
    expect(lines.sections[1].tools.map((t) => t.label)).toEqual([
      'Parallel channel', 'Price channel',
    ]);
  });

  it('gives every tool a label and icon id for the flyout row', () => {
    for (const group of DRAWING_TOOL_GROUPS) {
      for (const tool of drawingToolsInGroup(group)) {
        expect(tool.label).toBeTruthy();
        expect(tool.icon).toBeTruthy();
      }
    }
  });
});

describe('findDrawingTool', () => {
  it('returns the trend line tool by overlay name', () => {
    expect(findDrawingTool('segment')).toMatchObject({ name: 'segment', label: 'Trend line' });
  });

  it('returns null for an unknown overlay', () => {
    expect(findDrawingTool('pitchfork')).toBeNull();
  });
});
