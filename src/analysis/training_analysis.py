"""Training metric calculations for workout data."""

import pandas as pd


def build_exercise_summary(df):
    summary = df.groupby("exercise").agg(
        total_sets=("exercise", "count"),
        max_weight=("weight", "max"),
        total_volume=("volume", "sum")
    ).reset_index()

    return summary


def build_weekly_volume(df):
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"], format="%d %b %Y, %H:%M")
    df["week"] = df["date"].dt.to_period("W").astype(str)

    weekly = df.groupby("week").agg(
        total_volume=("volume", "sum"),
        total_sets=("exercise", "count")
    ).reset_index()

    return weekly


def build_prs(df):
    df_copy = df.copy()
    df_copy["date"] = pd.to_datetime(df_copy["date"], format="%d %b %Y, %H:%M")
    df_copy = df_copy.sort_values(by="date")

    prs = []

    for exercise in df_copy["exercise"].unique():
        ex_df = df_copy[df_copy["exercise"] == exercise]
        max_weight = ex_df["weight"].max()
        pr_row = ex_df[ex_df["weight"] == max_weight].iloc[0]

        prs.append({
            "exercise": exercise,
            "pr_weight": max_weight,
            "date": str(pr_row["date"])
        })

    return pd.DataFrame(prs)
