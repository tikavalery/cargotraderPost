import { createContext, useContext, useState } from 'react';
import { useLocation } from 'react-router-dom';

const SearchContext = createContext(null);

export function SearchProvider({ children }) {
  const { pathname } = useLocation();
  const [search, setSearch] = useState('');
  const [searchPath, setSearchPath] = useState(pathname);

  if (searchPath !== pathname) {
    setSearchPath(pathname);
    setSearch('');
  }

  return <SearchContext.Provider value={{ search, setSearch }}>{children}</SearchContext.Provider>;
}

export const useSyncedSearch = () => useContext(SearchContext);
