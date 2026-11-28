import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toClassicTarget } from './nav';

/** "Back to classic": opens the classic version of the current v2 page (see toClassicTarget). */
export default function useBackToClassic() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return useCallback(() => {
    const target = toClassicTarget(pathname);
    navigate(target.to, { state: target.state });
  }, [pathname, navigate]);
}
