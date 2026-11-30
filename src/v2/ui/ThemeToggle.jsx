import { LuMoon, LuSun } from 'react-icons/lu';
import { useTheme } from '../../context/ThemeContext';
import { IconButton } from './IconButton';

export default function ThemeToggle() {
  const { isDark, toggleTheme } = useTheme();
  return (
    <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
      {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
    </IconButton>
  );
}
