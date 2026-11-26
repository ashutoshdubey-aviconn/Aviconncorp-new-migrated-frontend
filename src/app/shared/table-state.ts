import { MatPaginator } from '@angular/material/paginator';
import { MatSort, SortDirection } from '@angular/material/sort';

/**
 * Where a table was left (page, rows per page, search, sort), kept for the browser tab
 * (sessionStorage), so coming back to a page (browser Back or breadcrumb) opens the
 * table where the user left it instead of on page 1. Added 2026-11-26.
 *
 * `scope` separates states that must not mix (e.g. one per customer).
 * Restore it before the paginator / sort are given to a MatTableDataSource that already
 * holds its rows (with no rows yet, the data source clamps the page back to 1).
 */
export interface TableState {
  pageIndex: number;
  pageSize: number;
  filter: string;
  active: string;
  direction: SortDirection;
  /** Anything else the table needs (e.g. a status filter). */
  extra?: Record<string, unknown>;
}

const PREFIX = 'tableState:';

export function loadTableState(key: string, scope = ''): TableState | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? 'null');
    return saved && saved.scope === scope ? saved.state as TableState : null;
  } catch {
    return null;
  }
}

export function saveTableState(key: string, paginator: MatPaginator | undefined, sort: MatSort | undefined,
                               filter: string, scope = '', extra?: Record<string, unknown>): void {
  const state: TableState = {
    pageIndex: paginator?.pageIndex ?? 0,
    pageSize: paginator?.pageSize ?? 0,
    filter,
    active: sort?.active ?? '',
    direction: sort?.direction ?? '',
    extra,
  };
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify({ scope, state }));
  } catch {
    /* storage blocked: the table just starts on page 1 */
  }
}

/** Puts the saved page, rows per page and sort on the paginator / sort (filter: the caller). */
export function applyTableState(state: TableState, paginator?: MatPaginator, sort?: MatSort): void {
  if (sort && state.active) {
    sort.active = state.active;
    sort.direction = state.direction;
  }
  if (paginator) {
    if (state.pageSize) {
      paginator.pageSize = state.pageSize;
    }
    paginator.pageIndex = state.pageIndex;
  }
}
