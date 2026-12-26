-- SHIVAM BAKERY schema for Supabase PostgreSQL. Run once in the SQL editor, then seed.sql.
-- Money is stored as integer paise (₹1 = 100) to avoid rounding errors.

create table users (
  id uuid primary key,                     -- same id as auth.users
  email text not null unique,
  name text not null,
  phone text,
  role text not null check (role in ('customer','owner','admin','delivery')),
  birthday date,
  referral_code text not null unique,
  referred_by uuid references users(id),
  whatsapp_opt_in boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table categories (
  id serial primary key,
  name text not null unique,
  slot text not null check (slot in ('morning','afternoon','evening','all')),
  slot_start time not null default '00:00',
  slot_end time not null default '23:59',
  sort int not null default 0,
  active boolean not null default true
);

create table products (
  id serial primary key,
  category_id int not null references categories(id),
  name text not null,
  description text not null default '',
  image_url text not null default '',
  price_paise int not null check (price_paise > 0),
  discount_price_paise int check (discount_price_paise > 0),
  stock int not null default 0 check (stock >= 0),
  low_stock_at int not null default 5,
  available boolean not null default true,
  is_special boolean not null default false,   -- today's special
  is_combo boolean not null default false,
  bogo boolean not null default false,         -- buy 1 get 1
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create table inventory (                        -- every stock movement, with optional expiry per batch
  id serial primary key,
  product_id int not null references products(id),
  change int not null,
  reason text not null,
  expires_on date,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table addresses (
  id serial primary key,
  user_id uuid not null references users(id) on delete cascade,
  label text not null default 'Home',
  line text not null,
  city text not null,
  pincode text not null,
  lat double precision,
  lng double precision,
  deleted boolean not null default false
);

create table coupons (
  id serial primary key,
  code text not null unique,
  description text not null default '',
  kind text not null check (kind in ('percent','flat','free_delivery')),
  value int not null default 0,                 -- percent, or paise for flat
  min_order_paise int not null default 0,
  max_discount_paise int,
  first_order_only boolean not null default false,
  birthday_only boolean not null default false,
  per_user_limit int not null default 100,
  expires_on date,
  active boolean not null default true
);

create table offers (                           -- daily and festival discounts
  id serial primary key,
  title text not null,
  percent int not null check (percent between 1 and 90),
  category_id int references categories(id),    -- null = everything
  starts_on date not null,
  ends_on date not null,
  active boolean not null default true
);

create table orders (
  id serial primary key,
  code text unique,
  user_id uuid not null references users(id),
  status text not null default 'placed' check (status in
    ('placed','accepted','preparing','ready','out_for_delivery','delivered','cancelled')),
  fulfilment text not null check (fulfilment in ('delivery','takeaway')),
  address_text text,
  lat double precision,
  lng double precision,
  scheduled_for timestamptz,
  instructions text not null default '',
  subtotal_paise int not null,
  discount_paise int not null default 0,
  points_used int not null default 0,
  delivery_paise int not null default 0,
  total_paise int not null,
  coupon_code text,
  payment_method text not null check (payment_method in ('cod','upi_qr','razorpay')),
  payment_status text not null default 'pending' check (payment_status in
    ('pending','submitted','paid','failed','refund_pending','refunded')),
  otp text not null,
  otp_attempts int not null default 0,
  eta timestamptz,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index on orders(user_id);
create index on orders(status);
create index on orders(created_at);

create table order_items (
  id serial primary key,
  order_id int not null references orders(id) on delete cascade,
  product_id int references products(id),       -- null for custom cakes
  name text not null,
  qty int not null check (qty > 0),
  free_qty int not null default 0,
  unit_paise int not null
);
create index on order_items(order_id);

create table payments (
  id serial primary key,
  order_id int not null references orders(id),
  user_id uuid not null references users(id),
  method text not null,
  amount_paise int not null,
  status text not null,
  gateway_order_id text,
  gateway_payment_id text,
  reference text,                               -- UTR for direct UPI
  created_at timestamptz not null default now()
);

create table delivery_personnel (
  user_id uuid primary key references users(id) on delete cascade,
  vehicle text not null default '',
  approved boolean not null default false,
  available boolean not null default false,
  lat double precision,
  lng double precision,
  located_at timestamptz
);

create table delivery_assignments (
  id serial primary key,
  order_id int not null references orders(id),
  driver_id uuid not null references delivery_personnel(user_id),
  status text not null default 'offered' check (status in ('offered','accepted','rejected','expired','completed','cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  completed_at timestamptz
);
create unique index one_live_assignment on delivery_assignments(order_id) where status in ('offered','accepted','completed');

create table reviews (
  id serial primary key,
  product_id int not null references products(id),
  user_id uuid not null references users(id),
  rating int not null check (rating between 1 and 5),
  body text not null default '',
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create table feedback (                         -- delivery feedback, complaints and support messages
  id serial primary key,
  user_id uuid not null references users(id),
  order_id int references orders(id),
  kind text not null check (kind in ('delivery','complaint','support')),
  rating int check (rating between 1 and 5),
  body text not null,
  status text not null default 'open' check (status in ('open','resolved')),
  reply text,
  created_at timestamptz not null default now()
);

create table saved_products (
  user_id uuid not null references users(id) on delete cascade,
  product_id int not null references products(id),
  kind text not null check (kind in ('favourite','wishlist')),
  primary key (user_id, product_id, kind)
);

create table notifications (
  id serial primary key,
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table cake_bookings (
  id serial primary key,
  order_id int not null unique references orders(id),
  user_id uuid not null references users(id),
  occasion text not null,
  flavour text not null,
  weight_kg double precision not null,
  design text not null,
  eggless boolean not null,
  message text not null default '',
  reference_url text,
  deliver_at timestamptz not null,
  estimate_paise int not null
);

create table loyalty_points (                   -- ledger; balance = sum(points)
  id serial primary key,
  user_id uuid not null references users(id) on delete cascade,
  order_id int references orders(id),
  points int not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table activity_logs (
  id serial primary key,
  user_id uuid references users(id) on delete set null,
  action text not null,
  created_at timestamptz not null default now()
);

create table settings (key text primary key, value jsonb not null);

-- ---------- Row Level Security ----------
-- The API server connects with the database owner and enforces roles itself.
-- These policies stop anyone using the public anon key from reading or writing other data.
do $$ declare t text; begin
  foreach t in array array['users','categories','products','inventory','addresses','coupons','offers','orders',
    'order_items','payments','delivery_personnel','delivery_assignments','reviews','feedback','saved_products',
    'notifications','cake_bookings','loyalty_points','activity_logs','settings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

grant select on categories, products, offers, reviews to anon, authenticated;
create policy public_categories on categories for select using (active);
create policy public_products on products for select using (not deleted);
create policy public_offers on offers for select using (active);
create policy public_reviews on reviews for select using (not hidden);

grant select on users, addresses, orders, order_items, payments, notifications, cake_bookings,
  loyalty_points, saved_products, feedback to authenticated;
create policy own_row on users for select to authenticated using (id = auth.uid());
do $$ declare t text; begin
  foreach t in array array['addresses','orders','payments','notifications','cake_bookings','loyalty_points','saved_products','feedback'] loop
    execute format('create policy own_rows on %I for select to authenticated using (user_id = auth.uid())', t);
  end loop;
end $$;
create policy own_items on order_items for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid()));

-- ---------- Storage bucket for product and cake images ----------
insert into storage.buckets (id, name, public) values ('images','images',true) on conflict do nothing;
