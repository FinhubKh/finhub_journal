import { drawingGroupById } from '../../../lib/chart/drawingTools';
import { DrawingToolIcon } from './drawingToolIcons';
import './drawingFlyout.css';

export default function DrawingToolFlyout({ groupId, activeTool, onPick, className = '' }) {
  const group = drawingGroupById(groupId);
  if (!group) return null;

  return (
    <div className={`draw-fly${className ? ` ${className}` : ''}`} role="menu" aria-label={group.label}>
      {group.sections.map((section, index) => (
        <div key={section.id} className="draw-fly__section">
          {index > 0 ? <div className="draw-fly__rule" aria-hidden="true" /> : null}
          <div className="draw-fly__title">{section.label}</div>
          {section.tools.map((tool) => (
            <button
              key={tool.name}
              type="button"
              role="menuitem"
              className={`draw-fly__item${activeTool === tool.name ? ' is-active' : ''}`}
              onClick={() => onPick(tool.name)}
            >
              <span className="draw-fly__icon"><DrawingToolIcon name={tool.icon} /></span>
              <span className="draw-fly__label">{tool.label}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
