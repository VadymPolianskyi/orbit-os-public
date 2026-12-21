import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { postToHub, hubOpenPath } from '../../utils/orbitHub';

// Only matters when embedded in Orbit: posts this app's current path up to
// the hub on every navigation, so Orbit can remember it and reopen this
// app's iframe at the same page after a hub refresh, instead of at its root.
// A no-op when opened standalone (window.parent === window).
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
    postToHub({ source: 'orbit-investment', type: 'orbit:route', path: location.pathname });
  }, [location.pathname]);

  return null;
}
