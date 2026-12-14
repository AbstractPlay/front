import React, { useContext, useMemo } from "react";
import { Link } from "react-router-dom";
import { createColumnHelper } from "@tanstack/react-table";
import { LadderContext } from "../Player";
import DataTable, { PROFILE_TABLE_PROPS } from "../shared/DataTable";
import { useTranslation } from "react-i18next";
import { ladderDetailPathActive } from "../../lib/ladderRoutes";

function Ladders() {
  const [ladders] = useContext(LadderContext);
  const { t } = useTranslation();

  const data = useMemo(
    () =>
      (ladders ?? []).map((row) => ({
        ladderId: row.ladderId,
        displayName: row.displayName,
        rank: row.rank,
      })),
    [ladders]
  );

  const columnHelper = createColumnHelper();
  const columns = useMemo(
    () => [
      columnHelper.accessor("displayName", {
        header: t("Ladder.name"),
        cell: (props) => (
          <Link to={ladderDetailPathActive(props.row.original.ladderId)}>
            {props.getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor("rank", {
        header: t("Ladder.rank"),
        cell: (props) => {
          const rank = props.getValue();
          return rank !== undefined && rank !== null
            ? t("Ladder.rankStanding", { rank })
            : "—";
        },
      }),
    ],
    [columnHelper, t]
  );

  if (!data.length) {
    return null;
  }

  return <DataTable data={data} columns={columns} {...PROFILE_TABLE_PROPS} />;
}

export default Ladders;