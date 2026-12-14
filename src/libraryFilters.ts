export type LibraryFilters = { search: string; folder: string | null; tag: string | null; favorites: boolean };
export const defaultLibraryFilters: LibraryFilters = { search: '', folder: null, tag: null, favorites: false };
export const unfiledFolder = 'unfiled';
