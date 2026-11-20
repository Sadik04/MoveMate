import { useEffect, useState } from 'react';
import { api } from '../api.js';

/** Loads one GET endpoint and returns { data, error, loading }. */
export default function useApi(path, token) {
  const [state, setState] = useState({ data: null, error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    setState({ data: null, error: null, loading: true });
    api(path, { token })
      .then((data) => !cancelled && setState({ data, error: null, loading: false }))
      .catch((error) => !cancelled && setState({ data: null, error, loading: false }));
    return () => {
      cancelled = true;
    };
  }, [path, token]);

  return state;
}
