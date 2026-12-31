-- +goose Up
CREATE TABLE finance.cards (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users.users (id) ON DELETE CASCADE,
    card_last4  text NOT NULL CHECK (card_last4 ~ '^[0-9]{4}$'),
    issuer      text,
    billing_day integer NOT NULL CHECK (billing_day BETWEEN 1 AND 31),
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT one_card_each UNIQUE (user_id, card_last4)
);

CREATE TABLE finance.categories (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users.users (id) ON DELETE CASCADE,
    name        text NOT NULL,
    icon        text NOT NULL,
    kind        text NOT NULL CHECK (kind IN ('expense', 'income')),
    sort_order  integer NOT NULL,
    archived_at timestamptz,
    UNIQUE (user_id, id)
);
CREATE UNIQUE INDEX one_active_name_each ON finance.categories (user_id, lower(name)) WHERE archived_at IS NULL;

CREATE TABLE finance.entries (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL REFERENCES users.users (id) ON DELETE CASCADE,
    client_id     text NOT NULL,
    category_id   uuid NOT NULL,
    occurred_on   date NOT NULL,
    amount_agorot integer NOT NULL CHECK (amount_agorot > 0),
    direction     text NOT NULL CHECK (direction IN ('expense', 'income', 'refund')),
    paid_with     text NOT NULL CHECK (paid_with IN ('card', 'bit', 'paybox', 'cash', 'transfer')),
    card_last4    text CHECK (card_last4 ~ '^[0-9]{4}$'),
    description   text NOT NULL,
    merchant      text,
    source        text NOT NULL CHECK (source IN ('manual', 'statement')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    CONSTRAINT digits_only_for_a_card CHECK ((paid_with = 'card') = (card_last4 IS NOT NULL)),
    -- What the phone sends twice makes one entry.
    CONSTRAINT one_entry_per_client_id UNIQUE (user_id, client_id),
    -- With the user, so an entry can't be in someone else's category. The app never deletes a category; the cascade is for
    -- a deleted account, whose categories may go before its entries.
    FOREIGN KEY (user_id, category_id) REFERENCES finance.categories (user_id, id) ON DELETE CASCADE
);
CREATE INDEX entries_by_day ON finance.entries (user_id, occurred_on) WHERE deleted_at IS NULL;
