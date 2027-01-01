import {
  LuArrowUpRight, LuMinus, LuPencil, LuRuler, LuSquare, LuType,
} from 'react-icons/lu';

function Svg({ children }) {
  return (
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const ICONS = {
  trend: (
    <Svg>
      <path d="M3.2 13.6 14.6 4.2" />
      <circle cx="3.2" cy="13.6" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="4.2" r="1.35" fill="currentColor" stroke="none" />
    </Svg>
  ),
  ray: (
    <Svg>
      <path d="M3.4 13.4 15.2 3.6" />
      <circle cx="3.4" cy="13.4" r="1.35" fill="currentColor" stroke="none" />
    </Svg>
  ),
  extended: (
    <Svg>
      <path d="M1.8 14.4 16.2 3.4" />
      <circle cx="6.2" cy="11.1" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="11.6" cy="6.8" r="1.25" fill="currentColor" stroke="none" />
    </Svg>
  ),
  hline: (
    <Svg>
      <path d="M2 9h14" />
      <circle cx="9" cy="9" r="1.35" fill="currentColor" stroke="none" />
    </Svg>
  ),
  hray: (
    <Svg>
      <path d="M3.2 9H16" />
      <circle cx="3.2" cy="9" r="1.35" fill="currentColor" stroke="none" />
    </Svg>
  ),
  vline: (
    <Svg>
      <path d="M9 2v14" />
      <circle cx="9" cy="9" r="1.35" fill="currentColor" stroke="none" />
    </Svg>
  ),
  price: (
    <Svg>
      <path d="M2 9h9.2" />
      <path d="M12.4 6.4 15.6 9l-3.2 2.6" />
      <circle cx="3.4" cy="9" r="1.25" fill="currentColor" stroke="none" />
    </Svg>
  ),
  arrow: (
    <Svg>
      <path d="M3.4 13.8 13.8 4.4" />
      <path d="M9.6 4.2h4.4v4.4" />
    </Svg>
  ),
  channel: (
    <Svg>
      <path d="M2.4 12.6 12.8 4.2" />
      <path d="M5.2 15.2 15.6 6.8" />
    </Svg>
  ),
  priceChannel: (
    <Svg>
      <path d="M2.4 12.2 12.6 4" />
      <path d="M5.4 15.2 15.6 7" />
      <path d="M3.9 13.7 14.1 5.5" strokeDasharray="1.6 1.8" />
    </Svg>
  ),
  fib: (
    <Svg>
      <path d="M2.5 4.2h13" />
      <path d="M2.5 7.4h13" />
      <path d="M2.5 10.6h13" />
      <path d="M2.5 13.8h13" />
    </Svg>
  ),
  fibExt: (
    <Svg>
      <path d="M3 14.2 8.2 4.2" />
      <path d="M8.2 4.2 14.8 11.4" />
      <path d="M2.5 8.6h13" />
      <path d="M2.5 12.2h13" />
    </Svg>
  ),
  rect: (
    <Svg>
      <rect x="3.2" y="4.2" width="11.6" height="9.6" rx="0.6" />
    </Svg>
  ),
  circle: (
    <Svg>
      <circle cx="9" cy="9" r="5.4" />
    </Svg>
  ),
  ellipse: (
    <Svg>
      <ellipse cx="9" cy="9" rx="6.2" ry="4.2" />
    </Svg>
  ),
  triangle: (
    <Svg>
      <path d="M9 3.4 15.2 14.2H2.8Z" />
    </Svg>
  ),
  brush: (
    <Svg>
      <path d="M4 13.8c1.6-3.8 3.2-6.8 6.4-9.4 1.2 1.4.6 2.8-.4 4.2-1.6 2.2-3.4 3.8-6 5.2Z" />
      <path d="M11.6 5.2 13.8 3" />
    </Svg>
  ),
  text: (
    <Svg>
      <path d="M4 4.4h10" />
      <path d="M9 4.4v9.4" />
      <path d="M6.6 13.8h4.8" />
    </Svg>
  ),
  annotation: (
    <Svg>
      <path d="M3.4 4.2h11.2v7.2H8.2L5 14.2v-2.8H3.4Z" />
    </Svg>
  ),
  tag: (
    <Svg>
      <path d="M3.2 8.2 8.4 3h6.4v6.4L9.6 14.6 3.2 8.2Z" />
      <circle cx="12.2" cy="5.8" r="0.9" fill="currentColor" stroke="none" />
    </Svg>
  ),
  long: (
    <Svg>
      <path d="M3 12.8h12" />
      <path d="M3 8.8h12" />
      <path d="M3 4.8h12" />
      <path d="M9 12.8V5.6" />
      <path d="M6.8 7.4 9 5.2l2.2 2.2" />
    </Svg>
  ),
  short: (
    <Svg>
      <path d="M3 5.2h12" />
      <path d="M3 9.2h12" />
      <path d="M3 13.2h12" />
      <path d="M9 5.2v7.2" />
      <path d="M6.8 10.6 9 12.8l2.2-2.2" />
    </Svg>
  ),
  priceRange: (
    <Svg>
      <path d="M9 3.2v11.6" />
      <path d="M6.6 5.4 9 3.2l2.4 2.2" />
      <path d="M6.6 12.6 9 14.8l2.4-2.2" />
      <path d="M4.2 3.2h9.6" />
      <path d="M4.2 14.8h9.6" />
    </Svg>
  ),
  dateRange: (
    <Svg>
      <path d="M3.2 9h11.6" />
      <path d="M5.4 6.6 3.2 9l2.2 2.4" />
      <path d="M12.6 6.6 14.8 9l-2.2 2.4" />
      <path d="M3.2 4.2v9.6" />
      <path d="M14.8 4.2v9.6" />
    </Svg>
  ),
  measure: (
    <Svg>
      <path d="M3.2 13.6 14.4 4.2" />
      <path d="M5.2 12.2h2.2" />
      <path d="M8.2 9.6h2.2" />
      <path d="M11.2 7h2.2" />
    </Svg>
  ),
};

const GROUP_ICONS = {
  minus: <LuMinus />,
  ruler: <LuRuler />,
  square: <LuSquare />,
  pencil: <LuPencil />,
  type: <LuType />,
  measure: <LuArrowUpRight />,
};

export function DrawingToolIcon({ name }) {
  return ICONS[name] || ICONS.trend;
}

export function DrawingGroupIcon({ name }) {
  return GROUP_ICONS[name] || GROUP_ICONS.minus;
}
