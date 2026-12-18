import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  getCoreRowModel,
  useReactTable,
  flexRender,
  createColumnHelper,
  getSortedRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
} from "@tanstack/react-table";
import { useStorageState } from "react-use-storage-state";
import PageHelmet from "./PageHelmet";
import { isoToCountryCode } from "../lib/isoToCountryCode";
import { compareStrings, stringColumnSortingFn } from "../lib/compareStrings";
import Flag from "./Flag";
import ActivityMarker from "./ActivityMarker";
import { useStore } from "../stores";
import { callAuthApi } from "../lib/api";
import {
  formatUserDisplayName,
  stripBotEmoji,
} from "./Bots/botUtils";
import OnVacationBadge from "./OnVacationBadge";
import UserDisplayNameWithSearchAlias from "./UserDisplayNameWithSearchAlias";
import PageLoading from "./shared/PageLoading";
import { EnlargeableUserAvatar } from "./AvatarLightbox";
import { buildDisplayNameSearchHaystack } from "../lib/displayNameSearch";
import { queryMatchesHaystack } from "../lib/searchQuery";
import { useSyncTablePageSize } from "../hooks/useTanstackTableEffects";
import { ensureFullUserDirectory } from "../lib/fetchUserNames";
import PlayerPersonalNoteButton from "./PlayerPersonalNoteButton";

const allSize = Number.MAX_SAFE_INTEGER;

/** @type {import("@tanstack/react-table").FilterFn<any>} */
function playersDirectoryGlobalFilterFn(row, _columnId, filterValue) {
  const { name, id } = row.original;
  const haystack = buildDisplayNameSearchHaystack(stripBotEmoji(name), id);
  return queryMatchesHaystack(filterValue, haystack);
}

function blockedPlayerIds(blocked) {
  if (blocked === undefined || blocked === null) {
    return [];
  }
  if (Array.isArray(blocked)) {
    return blocked;
  }
  if (blocked instanceof Set) {
    return [...blocked];
  }
  if (typeof blocked === "object") {
    const values = Object.values(blocked);
    if (values.every((value) => typeof value === "string")) {
      return values;
    }
    return Object.keys(blocked);
  }
  return [];
}

function parseBlockedBody(body) {
  if (body === undefined || body === null || body === "") {
    return null;
  }
  const parsed = typeof body === "string" ? JSON.parse(body) : body;
  return blockedPlayerIds(parsed);
}

function Players() {
  const { t, i18n } = useTranslation();
  const allUsers = useStore((state) => state.users);
  const usersLoaded = useStore((state) => state.usersLoaded);
  const globalMe = useStore((state) => state.globalMe);
  const connections = useStore((state) => state.connections);
  const [showState, showStateSetter] = useStorageState("players-show", 20);
  const [sorting, setSorting] = useState([{ id: "name", desc: false }]);
  const [globalFilter, globalFilterSetter] = useState(null);
  const [hideFilter, hideFilterSetter] = useStorageState(
    "players-hide",
    "red"
  );
  const [blockedFilter, blockedFilterSetter] = useStorageState(
    "players-blocked",
    "all"
  );
  const [countryFilter, countryFilterSetter] = useState("");
  const [usedCountries, usedCountriesSetter] = useState([]);

  useEffect(() => {
    if (
      allUsers !== undefined &&
      allUsers !== null &&
      Array.isArray(allUsers)
    ) {
      const uniques = new Set(
        allUsers.map(({ country }) => isoToCountryCode(country, "numeric"))
      );
      const used = [];
      for (const code of uniques) {
        if (code === undefined || code === null) {
          continue;
        }
        const name = isoToCountryCode(code, "countryName");
        if (name !== undefined && name !== null) {
          used.push([code, name]);
        }
      }
      used.sort((a, b) => compareStrings(a[1], b[1], i18n.language));
      usedCountriesSetter(used);
    }
  }, [allUsers, i18n.language]);

  useEffect(() => {
    if (hideFilter === "offline" && globalMe === null) {
      hideFilterSetter("none");
    }
  }, [globalMe, hideFilter, hideFilterSetter]);

  useEffect(() => {
    if (hideFilter === "none") {
      void ensureFullUserDirectory();
    }
  }, [hideFilter]);

  useEffect(() => {
    if (globalMe === null && blockedFilter !== "all") {
      blockedFilterSetter("all");
    }
  }, [globalMe, blockedFilter, blockedFilterSetter]);

  const toggleBlock = useCallback(async (playerId, isBlocked) => {
    const { globalMe, setGlobalMe } = useStore.getState();
    if (globalMe === null || playerId === globalMe.id) {
      return;
    }
    try {
      const res = await callAuthApi(
        isBlocked ? "unblock_player" : "block_player",
        { playerId }
      );
      if (!res) return;
      if (res.status !== 200) {
        const result = await res.json();
        console.log(
          `An error occurred while ${
            isBlocked ? "unblocking" : "blocking"
          } a player:\n${result}`
        );
      } else {
        const result = await res.json();
        setGlobalMe((prev) => {
          if (prev === null) {
            return prev;
          }
          const current = blockedPlayerIds(prev.blocked);
          let next = isBlocked
            ? current.filter((id) => id !== playerId)
            : current.includes(playerId)
            ? current
            : [...current, playerId];

          if (result.body) {
            try {
              const fromApi = parseBlockedBody(result.body);
              if (fromApi !== null) {
                const shouldBeBlocked = !isBlocked;
                const apiMatches = shouldBeBlocked
                  ? fromApi.includes(playerId)
                  : !fromApi.includes(playerId);
                if (apiMatches) {
                  next = fromApi;
                }
              }
            } catch (error) {
              console.log(error);
            }
          }

          return { ...prev, blocked: next };
        });
      }
    } catch (error) {
      console.log(error);
    }
  }, []);

  const data = useMemo(
    () =>
      allUsers === undefined || allUsers === null
        ? []
        : allUsers
            .map(({ id, name, country, lastSeen, bot, avatarStyle, avatarSeed, onVacation }) => {
              return {
                id,
                name: name ?? "",
                bot,
                country: isoToCountryCode(country, "numeric"),
                lastSeen,
                avatarStyle,
                avatarSeed,
                onVacation: onVacation === true,
              };
            })
            .filter(({ country }) => {
              if (countryFilter === "") {
                return true;
              } else {
                return country === countryFilter;
              }
            })
            .filter(({ lastSeen, id: userId }) => {
              const now = new Date().getTime();
              const delta = now - lastSeen;
              const threshYellow = 7 * 24 * 60 * 60 * 1000;
              const threshRed = 30 * 24 * 60 * 60 * 1000;
              if (hideFilter === "none") {
                return true;
              } else if (hideFilter === "offline" && globalMe !== null) {
                return connections.visibleUserIds.includes(userId);
              } else if (hideFilter === "red") {
                return delta < threshRed;
              } else {
                return delta < threshYellow;
              }
            })
            .filter(({ id: userId }) => {
              if (globalMe === null || blockedFilter === "all") {
                return true;
              }
              const blocked = blockedPlayerIds(globalMe.blocked);
              const isBlocked = blocked.includes(userId);
              if (blockedFilter === "hide") {
                return !isBlocked;
              } else if (blockedFilter === "only") {
                return isBlocked;
              }
              return true;
            })
            .sort((a, b) => compareStrings(a.name, b.name, i18n.language)),
    [allUsers, hideFilter, blockedFilter, countryFilter, connections, globalMe, i18n.language]
  );

  const columnHelper = createColumnHelper();
  const columns = useMemo(() => {
    if (allUsers === null) {
      return [];
    }
    const cols = [
      columnHelper.display({
        id: "avatar",
        header: "",
        enableSorting: false,
        cell: (props) => (
          <EnlargeableUserAvatar
            user={props.row.original}
            size={32}
            className="players-table-avatar"
          />
        ),
      }),
      columnHelper.accessor("name", {
        header: t("tables.name"),
        cell: (props) => (
          <>
            <Link to={`/player/${props.row.original.id}`}>
              <UserDisplayNameWithSearchAlias
                name={formatUserDisplayName(props.row.original, allUsers)}
              />
            </Link>
            <OnVacationBadge user={props.row.original} />
          </>
        ),
        sortingFn: stringColumnSortingFn(i18n.language),
      }),
      columnHelper.accessor("lastSeen", {
        header: t("tables.activity"),
        cell: (props) => (
          <ActivityMarker lastSeen={props.getValue()} size="m" />
        ),
      }),
      columnHelper.accessor("country", {
        header: t("tables.country"),
        cell: (props) =>
          !props.getValue() ? null : <Flag code={props.getValue()} size="m" />,
      }),
    ];
    if (globalMe !== null) {
      cols.push(
        columnHelper.display({
          id: "personalNote",
          header: "",
          enableSorting: false,
          cell: (props) => (
            <PlayerPersonalNoteButton subjectId={props.row.original.id} />
          ),
        })
      );
      cols.push(
        columnHelper.display({
          id: "block",
          header: "",
          cell: (props) => {
            const playerId = props.row.original.id;
            if (playerId === globalMe.id) {
              return null;
            }
            const blocked = blockedPlayerIds(globalMe.blocked);
            const isBlocked = blocked.includes(playerId);
            return (
              <button
                className="button is-small apButton"
                onClick={() => toggleBlock(playerId, isBlocked)}
              >
                {isBlocked ? t("Unblock") : t("Block")}
              </button>
            );
          },
        })
      );
    }
    return cols;
  }, [allUsers, columnHelper, globalMe, toggleBlock, t, i18n.language]);

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      globalFilter,
    },
    autoResetPageIndex: false,
    onSortingChange: setSorting,
    onGlobalFilterChange: globalFilterSetter,
    globalFilterFn: playersDirectoryGlobalFilterFn,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  useSyncTablePageSize(table, showState);

  const tableNavigation = (
    <>
      <div className="columns tableNav">
        <div className="column is-half is-offset-one-quarter">
          <div className="level smallerText has-text-centered">
            <div className="level-item">
              <div className="field">
                <div className="control">
                  <input
                    className="input is-small"
                    type="search"
                    placeholder={t("Search")}
                    onChange={(e) => globalFilterSetter(e.target.value)}
                    value={globalFilter ?? ""}
                  />
                </div>
              </div>
            </div>
            <div className="level-item">
              <button
                className="button is-small"
                onClick={() => table.setPageIndex(0)}
                disabled={!table.getCanPreviousPage()}
              >
                <span className="icon is-small">
                  <i className="fa fa-angle-double-left"></i>
                </span>
              </button>
              <button
                className="button is-small"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                <span className="icon is-small">
                  <i className="fa fa-angle-left"></i>
                </span>
              </button>
              <button
                className="button is-small"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                <span className="icon is-small">
                  <i className="fa fa-angle-right"></i>
                </span>
              </button>
              <button
                className="button is-small"
                onClick={() => table.setPageIndex(table.getPageCount() - 1)}
                disabled={!table.getCanNextPage()}
              >
                <span className="icon is-small">
                  <i className="fa fa-angle-double-right"></i>
                </span>
              </button>
            </div>
            <div className="level-item">
              <p>
                {t("Page")}{" "}
                <strong>{table.getState().pagination.pageIndex + 1}</strong>{" "}
                {t("of")} <strong>{table.getPageCount()}</strong> (
                {table.getPrePaginationRowModel().rows.length}{" "}
                {t("TotalPlayers")})
              </p>
            </div>
            {/* <div className="level-item">
                    <div className="field">
                        <span>|&nbsp;Go to page:</span>
                        <input
                            type="number"
                            defaultValue={table.getState().pagination.pageIndex + 1}
                            onChange={e => {
                                const page = e.target.value ? Number(e.target.value) - 1 : 0
                                table.setPageIndex(page)
                            }}
                            className="input is-small"
                        />
                    </div>
                </div> */}
            <div className="level-item">
              <div className="control">
                <div className="select is-small">
                  <select
                    value={table.getState().pagination.pageSize}
                    onChange={(e) => {
                      showStateSetter(Number(e.target.value));
                    }}
                  >
                    {[10, 20, 30, 40, 50, allSize].map((pageSize) => (
                      <option key={pageSize} value={pageSize}>
                        {t("Show")} {pageSize === allSize ? t("All") : pageSize}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  if (!usersLoaded) {
    return <PageLoading message={t("players.loading")} />;
  }

  return (
    <>
      <PageHelmet title="List of players" canonicalPath="/players">
        <meta
          property="og:description"
          content="List of players registered on Abstract Play"
        />
      </PageHelmet>
      <article>
        <h1 className="has-text-centered title">{t("PlayerList")}</h1>
        <div className="field has-text-centered">
          <div className="control">
            <label className="radio">
              <input
                type="radio"
                name="answer"
                defaultChecked={hideFilter === "none"}
                onClick={() => {
                  hideFilterSetter("none");
                }}
              />
              {t("ShowAll")}
            </label>
            <label className="radio">
              <input
                type="radio"
                name="answer"
                defaultChecked={hideFilter === "red"}
                onClick={() => hideFilterSetter("red")}
              />
              {t("players.filters.hideRed")}
            </label>
            <label className="radio">
              <input
                type="radio"
                name="answer"
                defaultChecked={hideFilter === "yellow"}
                onClick={() => hideFilterSetter("yellow")}
              />
              {t("players.filters.hideYellowRed")}
            </label>
            {globalMe === null ? null : (
              <label className="radio">
                <input
                  type="radio"
                  name="answer"
                  defaultChecked={hideFilter === "offline"}
                  onClick={() => hideFilterSetter("offline")}
                />
                {t("players.filters.hideOffline")}
              </label>
            )}
          </div>
          {globalMe === null ? null : (
            <div className="control">
              <label className="radio">
                <input
                  type="radio"
                  name="blockedFilter"
                  defaultChecked={blockedFilter === "all"}
                  onClick={() => blockedFilterSetter("all")}
                />
                {t("ShowAll")}
              </label>
              <label className="radio">
                <input
                  type="radio"
                  name="blockedFilter"
                  defaultChecked={blockedFilter === "hide"}
                  onClick={() => blockedFilterSetter("hide")}
                />
                {t("players.filters.hideBlocked")}
              </label>
              <label className="radio">
                <input
                  type="radio"
                  name="blockedFilter"
                  defaultChecked={blockedFilter === "only"}
                  onClick={() => blockedFilterSetter("only")}
                />
                {t("players.filters.showOnlyBlocked")}
              </label>
            </div>
          )}
          {usedCountries.length === 0 ? null : (
            <div className="control">
              <div className="select">
                <select onChange={(e) => countryFilterSetter(e.target.value)}>
                  <option value="" key={`countryFilter|all`}>
                    {t("ShowAllCountries")}
                  </option>
                  {usedCountries.map(([code, name]) => (
                    <option value={code} key={`countryFilter|${code}`}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="container">
          {tableNavigation}
          <table className="table apTable is-fullwidth">
            <thead>
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th key={header.id}>
                      {header.isPlaceholder ? null : (
                        <div
                          {...{
                            className: header.column.getCanSort()
                              ? "sortable"
                              : "",
                            onClick: header.column.getToggleSortingHandler(),
                          }}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                          {{
                            asc: (
                              <>
                                &nbsp;<i className="fa fa-angle-up"></i>
                              </>
                            ),
                            desc: (
                              <>
                                &nbsp;<i className="fa fa-angle-down"></i>
                              </>
                            ),
                          }[header.column.getIsSorted()] ?? null}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {tableNavigation}
        </div>
      </article>
    </>
  );
}

export default Players;
