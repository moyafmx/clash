# The data model uses star-schema naming, but data legibility outranks star-schema purity

Tables are named as dimensions and facts (`dim_teams`, `dim_players`, `dim_games`, and later `fact_` tables for Plays and Events). Each table name is `dim_` or `fact_` plus the snake_case plural of its TypeScript type. Where star-schema convention would make stored data harder for a person to read, such as opaque surrogate keys in every foreign key, we choose the more legible design. Each such deviation is recorded in its own ADR that cites this one.
