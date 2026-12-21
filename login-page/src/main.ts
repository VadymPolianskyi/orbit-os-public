import './style.css';
import { tinyauthApi } from './api';
import { start } from './app';

void start(document.getElementById('root')!, tinyauthApi(), {
  where: {
    path: location.pathname,
    search: location.search,
    host: location.hostname,
    protocol: location.protocol,
  },
  replace: (url) => location.replace(url),
  rewrite: (path) => history.replaceState(null, '', path),
});
