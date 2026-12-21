import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { postToHub, hubOpenPath } from './orbitHub';

export function RouteBridge() {
  const location = useLocation();
  const navigate = useNavigate();

  // The hub's quick actions ask this app to open a page (e.g. its add form).
  useEffect(() => {
    if (window.parent === window) return;
    function onMessage(e: MessageEvent) {
      const path = hubOpenPath(e);
      if (path) navigate(path);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [navigate]);

  useEffect(() => {
    if (window.parent === window) return;
    postToHub({ source: 'orbit-fitness', type: 'orbit:route', path: location.pathname });
  }, [location.pathname]);

  return null;
}
