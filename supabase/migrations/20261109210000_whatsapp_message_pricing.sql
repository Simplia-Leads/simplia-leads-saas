-- =============================================================================
-- Costos de WhatsApp en Campañas: tarifas por país y gasto por negocio
-- Doc: docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md
--
-- Meta cobra por mensaje entregado según la categoría y el país del número que
-- RECIBE (no el del negocio). Las tarifas son datos que Simplia edita en
-- /admin → Finanzas → Tarifas de WhatsApp. Editar nunca sobrescribe: cierra la
-- fila vigente e inserta otra. Cada envío guarda una instantánea de su precio,
-- así que cambiar una tarifa nunca recalcula lo ya enviado.
--
-- Semilla: hoja «List rates» en USD de Meta, vigente desde el 2026-10-01, y el
-- mapa oficial de prefijos → mercado («Pricing regions on the rate card»).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Países y su mercado de Meta
-- ---------------------------------------------------------------------------

create table if not exists public.whatsapp_pricing_countries (
    country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
    name_es text not null,
    -- Prefijos E.164 sin «+». Gana el más largo (1787 → Puerto Rico antes que 1 → EE. UU.).
    calling_prefixes text[] not null default array[]::text[],
    -- Nombre EXACTO de la columna «Market» del CSV de Meta (se usa al importarlo).
    meta_market text not null,
    is_active boolean not null default true,
    created_at timestamptz not null default now()
);

comment on table public.whatsapp_pricing_countries is
    'País → prefijos telefónicos y mercado de la tarifa de Meta. ZZ = «Otros países» (respaldo).';

create index if not exists whatsapp_pricing_countries_market_idx
    on public.whatsapp_pricing_countries (meta_market);

-- ---------------------------------------------------------------------------
-- 2. Tarifas por país y categoría (con historial)
-- ---------------------------------------------------------------------------

create table if not exists public.whatsapp_message_prices (
    id uuid primary key default gen_random_uuid(),
    country_code text not null references public.whatsapp_pricing_countries(country_code) on delete cascade,
    category text not null check (category in ('marketing', 'utility', 'authentication', 'service')),
    price_usd numeric(10, 6) not null check (price_usd >= 0 and price_usd < 10),
    effective_from timestamptz not null default now(),
    superseded_at timestamptz,
    source text not null default 'manual' check (source in ('seed', 'manual', 'meta_csv')),
    reason text not null default '',
    created_by uuid references auth.users(id) on delete set null,
    created_by_email text not null default '',
    created_at timestamptz not null default now()
);

comment on table public.whatsapp_message_prices is
    'Tarifa de lista USD por mensaje. Una sola fila vigente (superseded_at null) por país y categoría.';

create unique index if not exists whatsapp_message_prices_current_key
    on public.whatsapp_message_prices (country_code, category) where superseded_at is null;
create index if not exists whatsapp_message_prices_history_idx
    on public.whatsapp_message_prices (country_code, effective_from desc);

-- Datos de referencia sin inquilino: cualquiera con sesión los lee; solo service_role escribe.
alter table public.whatsapp_pricing_countries enable row level security;
alter table public.whatsapp_message_prices enable row level security;

drop policy if exists whatsapp_pricing_countries_read on public.whatsapp_pricing_countries;
create policy whatsapp_pricing_countries_read on public.whatsapp_pricing_countries
    for select to authenticated using (true);
drop policy if exists whatsapp_message_prices_read on public.whatsapp_message_prices;
create policy whatsapp_message_prices_read on public.whatsapp_message_prices
    for select to authenticated using (true);

revoke all on public.whatsapp_pricing_countries from anon, authenticated;
revoke all on public.whatsapp_message_prices from anon, authenticated;
grant select on public.whatsapp_pricing_countries to authenticated;
grant select on public.whatsapp_message_prices to authenticated;
grant all on public.whatsapp_pricing_countries to service_role;
grant all on public.whatsapp_message_prices to service_role;

-- ---------------------------------------------------------------------------
-- 3. Semilla
-- ---------------------------------------------------------------------------

insert into public.whatsapp_pricing_countries (country_code, name_es, calling_prefixes, meta_market)
values
    -- Mercados con tarifa propia (39)
    ('AR', 'Argentina', array['54'], 'Argentina'),
    ('BD', 'Bangladés', array['880'], 'Bangladesh'),
    ('BR', 'Brasil', array['55'], 'Brazil'),
    ('CL', 'Chile', array['56'], 'Chile'),
    ('CO', 'Colombia', array['57'], 'Colombia'),
    ('EG', 'Egipto', array['20'], 'Egypt'),
    ('FR', 'Francia', array['33'], 'France'),
    ('DE', 'Alemania', array['49'], 'Germany'),
    ('HK', 'Hong Kong', array['852'], 'Hong Kong'),
    ('HU', 'Hungría', array['36'], 'Hungary'),
    ('IN', 'India', array['91'], 'India'),
    ('ID', 'Indonesia', array['62'], 'Indonesia'),
    ('IL', 'Israel', array['972'], 'Israel'),
    ('IQ', 'Irak', array['964'], 'Iraq'),
    ('IT', 'Italia', array['39'], 'Italy'),
    ('KZ', 'Kazajistán', array['76', '77'], 'Kazakhstan'),
    ('KW', 'Kuwait', array['965'], 'Kuwait'),
    ('MY', 'Malasia', array['60'], 'Malaysia'),
    ('MX', 'México', array['52'], 'Mexico'),
    ('MA', 'Marruecos', array['212'], 'Morocco'),
    ('NP', 'Nepal', array['977'], 'Nepal'),
    ('NL', 'Países Bajos', array['31'], 'Netherlands'),
    ('NG', 'Nigeria', array['234'], 'Nigeria'),
    ('OM', 'Omán', array['968'], 'Oman'),
    ('PK', 'Pakistán', array['92'], 'Pakistan'),
    ('PE', 'Perú', array['51'], 'Peru'),
    ('PL', 'Polonia', array['48'], 'Poland'),
    ('QA', 'Catar', array['974'], 'Qatar'),
    ('RO', 'Rumania', array['40'], 'Romania'),
    ('RU', 'Rusia', array['7'], 'Russia'),
    ('SA', 'Arabia Saudita', array['966'], 'Saudi Arabia'),
    ('SG', 'Singapur', array['65'], 'Singapore'),
    ('LK', 'Sri Lanka', array['94'], 'Sri Lanka'),
    ('ZA', 'Sudáfrica', array['27'], 'South Africa'),
    ('ES', 'España', array['34'], 'Spain'),
    ('TR', 'Turquía', array['90'], 'Turkey'),
    ('UA', 'Ucrania', array['380'], 'Ukraine'),
    ('AE', 'Emiratos Árabes Unidos', array['971'], 'United Arab Emirates'),
    ('GB', 'Reino Unido', array['44'], 'United Kingdom'),
    -- Norteamérica
    ('US', 'Estados Unidos', array['1'], 'North America'),
    ('CA', 'Canadá', array[
        '1204', '1226', '1236', '1249', '1250', '1257', '1263', '1289', '1306', '1343', '1354', '1365',
        '1367', '1368', '1382', '1387', '1403', '1416', '1418', '1428', '1431', '1437', '1438', '1450',
        '1460', '1468', '1474', '1506', '1514', '1519', '1548', '1579', '1581', '1584', '1587', '1604',
        '1613', '1639', '1647', '1672', '1683', '1705', '1709', '1742', '1753', '1778', '1780', '1782',
        '1807', '1819', '1825', '1867', '1873', '1879', '1902', '1905', '1942'
    ], 'North America'),
    -- Resto de Latinoamérica (15)
    ('BO', 'Bolivia', array['591'], 'Rest of Latin America'),
    ('CR', 'Costa Rica', array['506'], 'Rest of Latin America'),
    ('DO', 'República Dominicana', array['1809', '1829', '1849'], 'Rest of Latin America'),
    ('EC', 'Ecuador', array['593'], 'Rest of Latin America'),
    ('SV', 'El Salvador', array['503'], 'Rest of Latin America'),
    ('GT', 'Guatemala', array['502'], 'Rest of Latin America'),
    ('HT', 'Haití', array['509'], 'Rest of Latin America'),
    ('HN', 'Honduras', array['504'], 'Rest of Latin America'),
    ('JM', 'Jamaica', array['1876', '1658'], 'Rest of Latin America'),
    ('NI', 'Nicaragua', array['505'], 'Rest of Latin America'),
    ('PA', 'Panamá', array['507'], 'Rest of Latin America'),
    ('PY', 'Paraguay', array['595'], 'Rest of Latin America'),
    ('PR', 'Puerto Rico', array['1787', '1939'], 'Rest of Latin America'),
    ('UY', 'Uruguay', array['598'], 'Rest of Latin America'),
    ('VE', 'Venezuela', array['58'], 'Rest of Latin America'),
    -- Resto de África (40)
    ('DZ', 'Argelia', array['213'], 'Rest of Africa'),
    ('AO', 'Angola', array['244'], 'Rest of Africa'),
    ('BJ', 'Benín', array['229'], 'Rest of Africa'),
    ('BW', 'Botsuana', array['267'], 'Rest of Africa'),
    ('BF', 'Burkina Faso', array['226'], 'Rest of Africa'),
    ('BI', 'Burundi', array['257'], 'Rest of Africa'),
    ('CM', 'Camerún', array['237'], 'Rest of Africa'),
    ('TD', 'Chad', array['235'], 'Rest of Africa'),
    ('CG', 'República del Congo', array['242'], 'Rest of Africa'),
    ('ER', 'Eritrea', array['291'], 'Rest of Africa'),
    ('ET', 'Etiopía', array['251'], 'Rest of Africa'),
    ('GA', 'Gabón', array['241'], 'Rest of Africa'),
    ('GM', 'Gambia', array['220'], 'Rest of Africa'),
    ('GH', 'Ghana', array['233'], 'Rest of Africa'),
    ('GW', 'Guinea-Bisáu', array['245'], 'Rest of Africa'),
    ('CI', 'Costa de Marfil', array['225'], 'Rest of Africa'),
    ('KE', 'Kenia', array['254'], 'Rest of Africa'),
    ('LS', 'Lesoto', array['266'], 'Rest of Africa'),
    ('LR', 'Liberia', array['231'], 'Rest of Africa'),
    ('LY', 'Libia', array['218'], 'Rest of Africa'),
    ('MG', 'Madagascar', array['261'], 'Rest of Africa'),
    ('MW', 'Malaui', array['265'], 'Rest of Africa'),
    ('ML', 'Malí', array['223'], 'Rest of Africa'),
    ('MR', 'Mauritania', array['222'], 'Rest of Africa'),
    ('MZ', 'Mozambique', array['258'], 'Rest of Africa'),
    ('NA', 'Namibia', array['264'], 'Rest of Africa'),
    ('NE', 'Níger', array['227'], 'Rest of Africa'),
    ('RW', 'Ruanda', array['250'], 'Rest of Africa'),
    ('SN', 'Senegal', array['221'], 'Rest of Africa'),
    ('SL', 'Sierra Leona', array['232'], 'Rest of Africa'),
    ('SO', 'Somalia', array['252'], 'Rest of Africa'),
    ('SS', 'Sudán del Sur', array['211'], 'Rest of Africa'),
    ('SD', 'Sudán', array['249'], 'Rest of Africa'),
    ('SZ', 'Esuatini', array['268'], 'Rest of Africa'),
    ('TZ', 'Tanzania', array['255'], 'Rest of Africa'),
    ('TG', 'Togo', array['228'], 'Rest of Africa'),
    ('TN', 'Túnez', array['216'], 'Rest of Africa'),
    ('UG', 'Uganda', array['256'], 'Rest of Africa'),
    ('ZM', 'Zambia', array['260'], 'Rest of Africa'),
    ('ZW', 'Zimbabue', array['263'], 'Rest of Africa'),
    -- Resto de Asia-Pacífico (16)
    ('AF', 'Afganistán', array['93'], 'Rest of Asia Pacific'),
    ('AU', 'Australia', array['61'], 'Rest of Asia Pacific'),
    ('KH', 'Camboya', array['855'], 'Rest of Asia Pacific'),
    ('CN', 'China', array['86'], 'Rest of Asia Pacific'),
    ('JP', 'Japón', array['81'], 'Rest of Asia Pacific'),
    ('LA', 'Laos', array['856'], 'Rest of Asia Pacific'),
    ('MN', 'Mongolia', array['976'], 'Rest of Asia Pacific'),
    ('NZ', 'Nueva Zelanda', array['64'], 'Rest of Asia Pacific'),
    ('PG', 'Papúa Nueva Guinea', array['675'], 'Rest of Asia Pacific'),
    ('PH', 'Filipinas', array['63'], 'Rest of Asia Pacific'),
    ('TW', 'Taiwán', array['886'], 'Rest of Asia Pacific'),
    ('TJ', 'Tayikistán', array['992'], 'Rest of Asia Pacific'),
    ('TH', 'Tailandia', array['66'], 'Rest of Asia Pacific'),
    ('TM', 'Turkmenistán', array['993'], 'Rest of Asia Pacific'),
    ('UZ', 'Uzbekistán', array['998'], 'Rest of Asia Pacific'),
    ('VN', 'Vietnam', array['84'], 'Rest of Asia Pacific'),
    -- Resto de Europa Central y Oriental (16)
    ('AL', 'Albania', array['355'], 'Rest of Central & Eastern Europe'),
    ('AM', 'Armenia', array['374'], 'Rest of Central & Eastern Europe'),
    ('AZ', 'Azerbaiyán', array['994'], 'Rest of Central & Eastern Europe'),
    ('BY', 'Bielorrusia', array['375'], 'Rest of Central & Eastern Europe'),
    ('BG', 'Bulgaria', array['359'], 'Rest of Central & Eastern Europe'),
    ('HR', 'Croacia', array['385'], 'Rest of Central & Eastern Europe'),
    ('CZ', 'Chequia', array['420'], 'Rest of Central & Eastern Europe'),
    ('GE', 'Georgia', array['995'], 'Rest of Central & Eastern Europe'),
    ('GR', 'Grecia', array['30'], 'Rest of Central & Eastern Europe'),
    ('LV', 'Letonia', array['371'], 'Rest of Central & Eastern Europe'),
    ('LT', 'Lituania', array['370'], 'Rest of Central & Eastern Europe'),
    ('MD', 'Moldavia', array['373'], 'Rest of Central & Eastern Europe'),
    ('MK', 'Macedonia del Norte', array['389'], 'Rest of Central & Eastern Europe'),
    ('RS', 'Serbia', array['381'], 'Rest of Central & Eastern Europe'),
    ('SK', 'Eslovaquia', array['421'], 'Rest of Central & Eastern Europe'),
    ('SI', 'Eslovenia', array['386'], 'Rest of Central & Eastern Europe'),
    -- Resto de Europa Occidental (9)
    ('AT', 'Austria', array['43'], 'Rest of Western Europe'),
    ('BE', 'Bélgica', array['32'], 'Rest of Western Europe'),
    ('DK', 'Dinamarca', array['45'], 'Rest of Western Europe'),
    ('FI', 'Finlandia', array['358'], 'Rest of Western Europe'),
    ('IE', 'Irlanda', array['353'], 'Rest of Western Europe'),
    ('NO', 'Noruega', array['47'], 'Rest of Western Europe'),
    ('PT', 'Portugal', array['351'], 'Rest of Western Europe'),
    ('SE', 'Suecia', array['46'], 'Rest of Western Europe'),
    ('CH', 'Suiza', array['41'], 'Rest of Western Europe'),
    -- Resto de Medio Oriente (4)
    ('BH', 'Baréin', array['973'], 'Rest of Middle East'),
    ('JO', 'Jordania', array['962'], 'Rest of Middle East'),
    ('LB', 'Líbano', array['961'], 'Rest of Middle East'),
    ('YE', 'Yemen', array['967'], 'Rest of Middle East'),
    -- Otros: países sin tarifa propia ni región («Other» en Meta)
    ('CU', 'Cuba', array['53'], 'Other'),
    ('BZ', 'Belice', array['501'], 'Other'),
    ('GY', 'Guyana', array['592'], 'Other'),
    ('SR', 'Surinam', array['597'], 'Other'),
    ('GF', 'Guayana Francesa', array['594'], 'Other'),
    ('GP', 'Guadalupe', array['590'], 'Other'),
    ('MQ', 'Martinica', array['596'], 'Other'),
    ('AW', 'Aruba', array['297'], 'Other'),
    ('CW', 'Curazao', array['599'], 'Other'),
    ('FK', 'Islas Malvinas', array['500'], 'Other'),
    ('GL', 'Groenlandia', array['299'], 'Other'),
    ('PM', 'San Pedro y Miquelón', array['508'], 'Other'),
    ('BS', 'Bahamas', array['1242'], 'Other'),
    ('BB', 'Barbados', array['1246'], 'Other'),
    ('AI', 'Anguila', array['1264'], 'Other'),
    ('AG', 'Antigua y Barbuda', array['1268'], 'Other'),
    ('VG', 'Islas Vírgenes Británicas', array['1284'], 'Other'),
    ('VI', 'Islas Vírgenes de EE. UU.', array['1340'], 'Other'),
    ('KY', 'Islas Caimán', array['1345'], 'Other'),
    ('BM', 'Bermudas', array['1441'], 'Other'),
    ('GD', 'Granada', array['1473'], 'Other'),
    ('TC', 'Islas Turcas y Caicos', array['1649'], 'Other'),
    ('MS', 'Montserrat', array['1664'], 'Other'),
    ('MP', 'Islas Marianas del Norte', array['1670'], 'Other'),
    ('GU', 'Guam', array['1671'], 'Other'),
    ('AS', 'Samoa Americana', array['1684'], 'Other'),
    ('SX', 'Sint Maarten', array['1721'], 'Other'),
    ('LC', 'Santa Lucía', array['1758'], 'Other'),
    ('DM', 'Dominica', array['1767'], 'Other'),
    ('VC', 'San Vicente y las Granadinas', array['1784'], 'Other'),
    ('TT', 'Trinidad y Tobago', array['1868'], 'Other'),
    ('KN', 'San Cristóbal y Nieves', array['1869'], 'Other'),
    ('IS', 'Islandia', array['354'], 'Other'),
    ('LU', 'Luxemburgo', array['352'], 'Other'),
    ('MT', 'Malta', array['356'], 'Other'),
    ('CY', 'Chipre', array['357'], 'Other'),
    ('EE', 'Estonia', array['372'], 'Other'),
    ('BA', 'Bosnia y Herzegovina', array['387'], 'Other'),
    ('ME', 'Montenegro', array['382'], 'Other'),
    ('XK', 'Kosovo', array['383'], 'Other'),
    ('AD', 'Andorra', array['376'], 'Other'),
    ('MC', 'Mónaco', array['377'], 'Other'),
    ('SM', 'San Marino', array['378'], 'Other'),
    ('VA', 'Ciudad del Vaticano', array['379'], 'Other'),
    ('LI', 'Liechtenstein', array['423'], 'Other'),
    ('GI', 'Gibraltar', array['350'], 'Other'),
    ('FO', 'Islas Feroe', array['298'], 'Other'),
    ('CV', 'Cabo Verde', array['238'], 'Other'),
    ('ST', 'Santo Tomé y Príncipe', array['239'], 'Other'),
    ('GQ', 'Guinea Ecuatorial', array['240'], 'Other'),
    ('CD', 'República Democrática del Congo', array['243'], 'Other'),
    ('CF', 'República Centroafricana', array['236'], 'Other'),
    ('GN', 'Guinea', array['224'], 'Other'),
    ('DJ', 'Yibuti', array['253'], 'Other'),
    ('SC', 'Seychelles', array['248'], 'Other'),
    ('MU', 'Mauricio', array['230'], 'Other'),
    ('KM', 'Comoras', array['269'], 'Other'),
    ('RE', 'Reunión', array['262'], 'Other'),
    ('SH', 'Santa Elena', array['290'], 'Other'),
    ('KR', 'Corea del Sur', array['82'], 'Other'),
    ('KP', 'Corea del Norte', array['850'], 'Other'),
    ('MO', 'Macao', array['853'], 'Other'),
    ('MM', 'Myanmar', array['95'], 'Other'),
    ('BN', 'Brunéi', array['673'], 'Other'),
    ('TL', 'Timor Oriental', array['670'], 'Other'),
    ('BT', 'Bután', array['975'], 'Other'),
    ('MV', 'Maldivas', array['960'], 'Other'),
    ('KG', 'Kirguistán', array['996'], 'Other'),
    ('IR', 'Irán', array['98'], 'Other'),
    ('SY', 'Siria', array['963'], 'Other'),
    ('PS', 'Palestina', array['970'], 'Other'),
    ('FJ', 'Fiyi', array['679'], 'Other'),
    ('NC', 'Nueva Caledonia', array['687'], 'Other'),
    ('PF', 'Polinesia Francesa', array['689'], 'Other'),
    ('WS', 'Samoa', array['685'], 'Other'),
    ('TO', 'Tonga', array['676'], 'Other'),
    ('VU', 'Vanuatu', array['678'], 'Other'),
    ('SB', 'Islas Salomón', array['677'], 'Other'),
    ('KI', 'Kiribati', array['686'], 'Other'),
    ('FM', 'Micronesia', array['691'], 'Other'),
    ('MH', 'Islas Marshall', array['692'], 'Other'),
    ('PW', 'Palaos', array['680'], 'Other'),
    ('NR', 'Nauru', array['674'], 'Other'),
    ('TV', 'Tuvalu', array['688'], 'Other'),
    ('CK', 'Islas Cook', array['682'], 'Other'),
    -- Respaldo: un número cuyo prefijo no está en la tabla
    ('ZZ', 'Otros países', array[]::text[], 'Other')
on conflict (country_code) do nothing;

-- Hoja «List rates» USD de Meta, vigente desde el 2026-10-01. Servicio = columna «Service».
with market_rates (meta_market, marketing, utility, authentication, service) as (
    values
        ('Argentina', 0.0618, 0.026, 0.026, 0.026),
        ('Bangladesh', 0.0732, 0.0037, 0.0037, 0.0037),
        ('Brazil', 0.0625, 0.0068, 0.0068, 0.0068),
        ('Chile', 0.0889, 0.02, 0.02, 0.02),
        ('Colombia', 0.0125, 0.0008, 0.0008, 0.0008),
        ('Egypt', 0.0644, 0.0036, 0.0036, 0.0036),
        ('France', 0.0859, 0.03, 0.03, 0.03),
        ('Germany', 0.1365, 0.055, 0.055, 0.055),
        ('Hong Kong', 0.0732, 0.026, 0.026, 0.026),
        ('Hungary', 0.086, 0.035, 0.035, 0.035),
        ('India', 0.0118, 0.0014, 0.0014, 0.0014),
        ('Indonesia', 0.0411, 0.025, 0.025, 0.025),
        ('Iraq', 0.0341, 0.0079, 0.0079, 0.0079),
        ('Israel', 0.0353, 0.0053, 0.0053, 0.0053),
        ('Italy', 0.0795, 0.03, 0.03, 0.03),
        ('Kazakhstan', 0.0604, 0.018, 0.018, 0.018),
        ('Kuwait', 0.0792, 0.044, 0.044, 0.044),
        ('Malaysia', 0.086, 0.014, 0.014, 0.014),
        ('Mexico', 0.0397, 0.0085, 0.0085, 0.0085),
        ('Morocco', 0.0414, 0.023, 0.023, 0.023),
        ('Netherlands', 0.1597, 0.05, 0.05, 0.05),
        ('Nepal', 0.0732, 0.0034, 0.0034, 0.0034),
        ('Nigeria', 0.0516, 0.0067, 0.0067, 0.0067),
        ('Oman', 0.0341, 0.0247, 0.0247, 0.0247),
        ('Pakistan', 0.0473, 0.015, 0.015, 0.015),
        ('Peru', 0.0703, 0.03, 0.03, 0.03),
        ('Poland', 0.0366, 0.0122, 0.0122, 0.0122),
        ('Qatar', 0.0341, 0.012, 0.012, 0.012),
        ('Romania', 0.086, 0.029, 0.029, 0.029),
        ('Russia', 0.0802, 0.04, 0.04, 0.04),
        ('Saudi Arabia', 0.0576, 0.0107, 0.0107, 0.0107),
        ('Singapore', 0.0732, 0.016, 0.016, 0.016),
        ('South Africa', 0.0379, 0.0095, 0.0095, 0.0095),
        ('Spain', 0.0707, 0.02, 0.02, 0.02),
        ('Sri Lanka', 0.0732, 0.002, 0.002, 0.002),
        ('Turkey', 0.0109, 0.0009, 0.0009, 0.0009),
        ('Ukraine', 0.086, 0.0298, 0.0298, 0.0298),
        ('United Arab Emirates', 0.0576, 0.0157, 0.0157, 0.0157),
        ('United Kingdom', 0.0635, 0.022, 0.022, 0.022),
        ('North America', 0.025, 0.0034, 0.0034, 0.0034),
        ('Rest of Africa', 0.0225, 0.004, 0.004, 0.004),
        ('Rest of Asia Pacific', 0.0842, 0.0113, 0.0113, 0.0113),
        ('Rest of Central & Eastern Europe', 0.086, 0.0212, 0.0212, 0.0212),
        ('Rest of Latin America', 0.074, 0.0113, 0.0113, 0.0113),
        ('Rest of Middle East', 0.0392, 0.0091, 0.0091, 0.0091),
        ('Rest of Western Europe', 0.0592, 0.0171, 0.0171, 0.0171),
        ('Other', 0.0604, 0.0077, 0.0077, 0.0077)
)
insert into public.whatsapp_message_prices (country_code, category, price_usd, effective_from, source, reason)
select c.country_code, x.category, x.price, timestamptz '2026-10-01 00:00:00+00', 'seed',
       'Tarifa de lista USD de Meta vigente desde el 2026-10-01'
from public.whatsapp_pricing_countries c
join market_rates r on r.meta_market = c.meta_market
cross join lateral (values
    ('marketing', r.marketing),
    ('utility', r.utility),
    ('authentication', r.authentication),
    ('service', r.service)
) as x(category, price)
where not exists (
    select 1 from public.whatsapp_message_prices p
    where p.country_code = c.country_code and p.category = x.category and p.superseded_at is null
);

-- ---------------------------------------------------------------------------
-- 4. Funciones de precio (única fuente: el navegador no calcula precios)
-- ---------------------------------------------------------------------------

-- País de la tarifa para un número: el prefijo más largo; ZZ si ninguno coincide.
create or replace function public.whatsapp_pricing_country_for_phone(p_phone text)
returns text
language sql
stable
set search_path = public
as $$
    select coalesce((
        select c.country_code
        from public.whatsapp_pricing_countries c
        cross join lateral unnest(c.calling_prefixes) as prefix
        where c.is_active
          and regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') like prefix || '%'
        order by length(prefix) desc, c.country_code
        limit 1
    ), 'ZZ');
$$;

-- Categoría cobrable de un envío de campaña; null = Meta no lo cobra (canal que no es WhatsApp).
create or replace function public.campaign_cost_category(p_kind text, p_channel text, p_template_category text)
returns text
language sql
immutable
as $$
    select case
        when p_kind = 'template' then
            case lower(coalesce(p_template_category, ''))
                when 'utility' then 'utility'
                when 'authentication' then 'authentication'
                else 'marketing' -- sin categoría asignada todavía: la más cara, para no subestimar
            end
        when p_kind = 'window' and coalesce(p_channel, 'whatsapp') = 'whatsapp' then 'service'
        else null
    end;
$$;

-- Precio vigente de un mensaje. Si el país no tiene fila para esa categoría, usa ZZ.
create or replace function public.whatsapp_message_price(p_phone text, p_category text)
returns table (country_code text, category text, price_usd numeric, price_id uuid)
language sql
stable
set search_path = public
as $$
    with c as (select public.whatsapp_pricing_country_for_phone(p_phone) as code)
    select
        c.code,
        p_category,
        coalesce(p.price_usd, z.price_usd, 0)::numeric,
        coalesce(p.id, z.id)
    from c
    left join public.whatsapp_message_prices p
      on p.country_code = c.code and p.category = p_category and p.superseded_at is null
    left join public.whatsapp_message_prices z
      on z.country_code = 'ZZ' and z.category = p_category and z.superseded_at is null;
$$;

revoke all on function public.whatsapp_pricing_country_for_phone(text) from public, anon;
revoke all on function public.whatsapp_message_price(text, text) from public, anon;
revoke all on function public.campaign_cost_category(text, text, text) from public, anon;
grant execute on function public.whatsapp_pricing_country_for_phone(text) to authenticated, service_role;
grant execute on function public.whatsapp_message_price(text, text) to authenticated, service_role;
grant execute on function public.campaign_cost_category(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Instantánea de costo por destinatario
-- ---------------------------------------------------------------------------

alter table public.campaign_recipients
    add column if not exists cost_country_code text,
    add column if not exists cost_category text
        check (cost_category is null or cost_category in ('marketing', 'utility', 'authentication', 'service')),
    add column if not exists cost_usd numeric(10, 6),
    add column if not exists cost_price_id uuid references public.whatsapp_message_prices(id) on delete set null;

create index if not exists campaign_recipients_cost_idx
    on public.campaign_recipients (organization_id, sent_at) where status = 'sent';

-- Igual que antes, más la instantánea al pasar a «sent».
create or replace function public.release_campaign_recipient(
    p_recipient_id uuid,
    p_status text,
    p_skip_reason text default null,
    p_provider_message_id text default null,
    p_rendered_text text default null,
    p_error text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_kind text;
    v_channel text;
    v_phone text;
    v_template_category text;
    v_category text;
    v_country text;
    v_price numeric;
    v_price_id uuid;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_status not in ('sent', 'failed', 'skipped', 'retry') then
        raise exception 'invalid status %', p_status using errcode = '22023';
    end if;

    if p_status = 'sent' then
        select cp.kind, r.channel, r.phone_e164, coalesce(nullif(t.category, ''), t.category_requested)
        into v_kind, v_channel, v_phone, v_template_category
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        left join public.whatsapp_templates t on t.id = cp.template_id
        where r.id = p_recipient_id;

        v_category := public.campaign_cost_category(v_kind, v_channel, v_template_category);
        if v_category is not null then
            select mp.country_code, mp.price_usd, mp.price_id
            into v_country, v_price, v_price_id
            from public.whatsapp_message_price(v_phone, v_category) mp;
        end if;
    end if;

    update public.campaign_recipients
    set status = case
            when p_status = 'retry' and attempts >= 3 then 'failed'
            when p_status = 'retry' then 'pending'
            else p_status
        end,
        scheduled_for = case when p_status = 'retry' then now() + interval '5 minutes' else scheduled_for end,
        skip_reason = case when p_status = 'skipped' then p_skip_reason else skip_reason end,
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        rendered_text = coalesce(p_rendered_text, rendered_text),
        sent_at = case when p_status = 'sent' then now() else sent_at end,
        error_message = case when p_status in ('failed', 'retry') then left(p_error, 1500) else error_message end,
        cost_category = case when p_status = 'sent' then v_category else cost_category end,
        cost_country_code = case when p_status = 'sent' then v_country else cost_country_code end,
        cost_usd = case when p_status = 'sent' then coalesce(v_price, 0) else cost_usd end,
        cost_price_id = case when p_status = 'sent' then v_price_id else cost_price_id end
    where id = p_recipient_id and status = 'claimed';
end;
$$;

revoke all on function public.release_campaign_recipient(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.release_campaign_recipient(uuid, text, text, text, text, text) to service_role;

-- Envíos que ya existían: se valoran con la tarifa vigente al aplicar esta migración.
update public.campaign_recipients r
set cost_category = x.category,
    cost_country_code = case when x.category is null then null else
        (select mp.country_code from public.whatsapp_message_price(r.phone_e164, x.category) mp) end,
    cost_usd = case when x.category is null then 0 else
        coalesce((select mp.price_usd from public.whatsapp_message_price(r.phone_e164, x.category) mp), 0) end,
    cost_price_id = case when x.category is null then null else
        (select mp.price_id from public.whatsapp_message_price(r.phone_e164, x.category) mp) end
from (
    select r2.id, public.campaign_cost_category(cp.kind, r2.channel, coalesce(nullif(t.category, ''), t.category_requested)) as category
    from public.campaign_recipients r2
    join public.campaigns cp on cp.id = r2.campaign_id
    left join public.whatsapp_templates t on t.id = cp.template_id
    where r2.status = 'sent' and r2.cost_usd is null
) x
where r.id = x.id;

-- ---------------------------------------------------------------------------
-- 6. País del negocio (valor por defecto de la vista de costos)
-- ---------------------------------------------------------------------------

-- 1) País fiscal, si está en la tabla. 2) País del número de WhatsApp conectado. 3) null = «Todos».
create or replace function public.campaign_business_pricing_country(p_organization_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_country text;
    v_phone text;
begin
    if not (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    select bp.tax_id_country into v_country
    from public.organization_billing_profiles bp
    where bp.organization_id = p_organization_id;

    if v_country is not null and exists (
        select 1 from public.whatsapp_pricing_countries c where c.country_code = v_country and c.country_code <> 'ZZ'
    ) then
        return v_country;
    end if;

    select a.display_phone_number into v_phone
    from public.organization_whatsapp_cloud_accounts a
    where a.organization_id = p_organization_id;

    if coalesce(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g'), '') <> '' then
        v_country := public.whatsapp_pricing_country_for_phone(v_phone);
        if v_country <> 'ZZ' then
            return v_country;
        end if;
    end if;

    return null;
end;
$$;

revoke all on function public.campaign_business_pricing_country(uuid) from public, anon;
grant execute on function public.campaign_business_pricing_country(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Estimación antes de lanzar
-- ---------------------------------------------------------------------------

-- Con p_campaign_id de una campaña ya lanzada o con lista importada: sus destinatarios pendientes.
-- Si no: los candidatos de conversaciones con p_kind y p_filters (lo que el editor muestra en vivo).
-- p_template_id permite estimar con la plantilla elegida aunque aún no esté guardada.
create or replace function public.campaign_cost_estimate(
    p_organization_id uuid,
    p_kind text,
    p_template_id uuid default null,
    p_campaign_id uuid default null,
    p_filters jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, cw
as $$
declare
    v_campaign public.campaigns%rowtype;
    v_template_category text;
    v_use_recipients boolean := false;
    v_result jsonb;
begin
    if not (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_kind not in ('window', 'template') then
        raise exception 'invalid kind %', p_kind using errcode = '22023';
    end if;

    if p_campaign_id is not null then
        select * into v_campaign
        from public.campaigns
        where id = p_campaign_id and organization_id = p_organization_id;
        if found then
            v_use_recipients := v_campaign.audience_source = 'import' or v_campaign.status <> 'draft';
        end if;
    end if;

    select coalesce(nullif(t.category, ''), t.category_requested) into v_template_category
    from public.whatsapp_templates t
    where t.organization_id = p_organization_id
      and t.id = coalesce(p_template_id, v_campaign.template_id);

    with targets as (
        select r.phone_e164 as phone, r.channel
        from public.campaign_recipients r
        where v_use_recipients
          and r.campaign_id = p_campaign_id
          and r.status in ('pending', 'claimed')
        union all
        select d.phone_e164, d.channel
        from (
            select distinct on (coalesce(c.phone_e164, c.chatwoot_conversation_id::text)) c.*
            from public.campaign_conversation_candidates(
                p_organization_id,
                case when p_kind = 'window' then 'open' else 'closed' end,
                coalesce(p_filters, '{}'::jsonb)
            ) c
            where not v_use_recipients
            order by coalesce(c.phone_e164, c.chatwoot_conversation_id::text), c.last_incoming_at desc
        ) d
        where d.phone_e164 is null or not exists (
            select 1 from public.campaign_suppressions s
            where s.organization_id = p_organization_id and s.phone_e164 = d.phone_e164
        )
    ),
    priced as (
        select t.phone, t.channel, cat.category, mp.country_code, coalesce(mp.price_usd, 0) as price
        from targets t
        cross join lateral (select public.campaign_cost_category(p_kind, t.channel, v_template_category) as category) cat
        left join lateral public.whatsapp_message_price(t.phone, cat.category) mp on cat.category is not null
    ),
    by_country as (
        select p.country_code, count(*) as messages, max(p.price) as unit_price, sum(p.price) as total
        from priced p
        where p.category is not null
        group by p.country_code
    )
    select jsonb_build_object(
        'category', public.campaign_cost_category(p_kind, 'whatsapp', v_template_category),
        'messages', (select count(*) from priced),
        'billableMessages', (select count(*) from priced where category is not null),
        'totalUsd', coalesce((select sum(price) from priced where category is not null), 0),
        'byCountry', coalesce((
            select jsonb_agg(jsonb_build_object(
                'countryCode', bc.country_code,
                'countryName', coalesce(wc.name_es, bc.country_code),
                'messages', bc.messages,
                'unitPriceUsd', bc.unit_price,
                'totalUsd', bc.total
            ) order by bc.total desc)
            from by_country bc
            left join public.whatsapp_pricing_countries wc on wc.country_code = bc.country_code
        ), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

revoke all on function public.campaign_cost_estimate(uuid, text, uuid, uuid, jsonb) from public, anon;
grant execute on function public.campaign_cost_estimate(uuid, text, uuid, uuid, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Resumen de gasto (pestaña «Costos» y detalle de campaña)
-- ---------------------------------------------------------------------------

-- Gastado: destinatarios «sent» con sent_at en [p_from, p_to], valorados con su instantánea.
-- Por gastar: pendientes de campañas programadas, enviándose o pausadas, a la tarifa vigente
-- (no depende del rango de fechas).
-- p_filters: {countryCodes: [..], categories: [..], kinds: [..], campaignIds: [..]}
create or replace function public.campaign_cost_summary(
    p_organization_id uuid,
    p_from timestamptz default null,
    p_to timestamptz default null,
    p_filters jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_filters jsonb := coalesce(p_filters, '{}'::jsonb);
    v_countries text[];
    v_categories text[];
    v_kinds text[];
    v_campaigns uuid[];
    v_result jsonb;
begin
    if not (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    v_countries := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'countryCodes', '[]'::jsonb)) x), array[]::text[]);
    v_categories := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'categories', '[]'::jsonb)) x), array[]::text[]);
    v_kinds := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'kinds', '[]'::jsonb)) x), array[]::text[]);
    v_campaigns := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(v_filters -> 'campaignIds', '[]'::jsonb)) x), array[]::uuid[]);

    with sent as (
        select r.campaign_id, r.sent_at, r.cost_category as category, r.cost_country_code as country_code,
               coalesce(r.cost_usd, 0) as usd
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        where r.organization_id = p_organization_id
          and r.status = 'sent'
          and (p_from is null or r.sent_at >= p_from)
          and (p_to is null or r.sent_at <= p_to)
          and (cardinality(v_kinds) = 0 or cp.kind = any(v_kinds))
          and (cardinality(v_campaigns) = 0 or r.campaign_id = any(v_campaigns))
          and (cardinality(v_categories) = 0 or r.cost_category = any(v_categories))
          and (cardinality(v_countries) = 0 or r.cost_country_code = any(v_countries))
    ),
    pending_raw as (
        select r.campaign_id, r.phone_e164, r.channel, cp.kind,
               public.campaign_cost_category(cp.kind, r.channel, coalesce(nullif(t.category, ''), t.category_requested)) as category
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        left join public.whatsapp_templates t on t.id = cp.template_id
        where r.organization_id = p_organization_id
          and r.status in ('pending', 'claimed')
          and cp.status in ('scheduled', 'sending', 'paused')
          and cp.deleted_at is null
          and (cardinality(v_kinds) = 0 or cp.kind = any(v_kinds))
          and (cardinality(v_campaigns) = 0 or r.campaign_id = any(v_campaigns))
    ),
    pending as (
        select pr.campaign_id, pr.category, mp.country_code, coalesce(mp.price_usd, 0) as usd
        from pending_raw pr
        left join lateral public.whatsapp_message_price(pr.phone_e164, pr.category) mp on pr.category is not null
        where pr.category is not null
          and (cardinality(v_categories) = 0 or pr.category = any(v_categories))
          and (cardinality(v_countries) = 0 or mp.country_code = any(v_countries))
    ),
    billable as (
        select * from sent where category is not null
    ),
    campaign_rows as (
        select cp.id, cp.name, cp.kind, cp.status, cp.deleted_at, cp.created_at,
               coalesce(s.sent_messages, 0) as sent_messages,
               coalesce(s.billable_messages, 0) as billable_messages,
               coalesce(s.spent, 0) as spent,
               coalesce(p.pending_messages, 0) as pending_messages,
               coalesce(p.pending_usd, 0) as pending_usd,
               coalesce(s.category, p.category) as category
        from public.campaigns cp
        left join (
            select campaign_id, count(*) as sent_messages,
                   count(*) filter (where category is not null) as billable_messages,
                   sum(usd) as spent, max(category) as category
            from sent group by campaign_id
        ) s on s.campaign_id = cp.id
        left join (
            select campaign_id, count(*) as pending_messages, sum(usd) as pending_usd, max(category) as category
            from pending group by campaign_id
        ) p on p.campaign_id = cp.id
        where cp.organization_id = p_organization_id
          and (s.campaign_id is not null or p.campaign_id is not null)
    )
    select jsonb_build_object(
        'spentUsd', coalesce((select sum(usd) from billable), 0),
        'billableMessages', (select count(*) from billable),
        'sentMessages', (select count(*) from sent),
        'pendingUsd', coalesce((select sum(usd) from pending), 0),
        'pendingMessages', (select count(*) from pending),
        'monthly', coalesce((
            select jsonb_agg(jsonb_build_object('month', m.month, 'category', m.category, 'usd', m.usd, 'messages', m.messages)
                order by m.month, m.category)
            from (
                select to_char(date_trunc('month', b.sent_at), 'YYYY-MM') as month, b.category,
                       sum(b.usd) as usd, count(*) as messages
                from billable b
                group by 1, 2
            ) m
        ), '[]'::jsonb),
        'byCategory', coalesce((
            select jsonb_agg(jsonb_build_object('category', c.category, 'usd', c.usd, 'messages', c.messages) order by c.usd desc)
            from (select b.category, sum(b.usd) as usd, count(*) as messages from billable b group by b.category) c
        ), '[]'::jsonb),
        'byCountry', coalesce((
            select jsonb_agg(jsonb_build_object(
                'countryCode', c.country_code, 'countryName', coalesce(wc.name_es, c.country_code),
                'usd', c.usd, 'messages', c.messages
            ) order by c.usd desc)
            from (select b.country_code, sum(b.usd) as usd, count(*) as messages from billable b group by b.country_code) c
            left join public.whatsapp_pricing_countries wc on wc.country_code = c.country_code
        ), '[]'::jsonb),
        'byCampaign', coalesce((
            select jsonb_agg(jsonb_build_object(
                'campaignId', cr.id, 'name', cr.name, 'kind', cr.kind, 'status', cr.status,
                'deletedAt', cr.deleted_at, 'category', cr.category,
                'sentMessages', cr.sent_messages, 'billableMessages', cr.billable_messages,
                'spentUsd', cr.spent, 'pendingMessages', cr.pending_messages, 'pendingUsd', cr.pending_usd
            ) order by cr.spent + cr.pending_usd desc, cr.created_at desc)
            from campaign_rows cr
        ), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

revoke all on function public.campaign_cost_summary(uuid, timestamptz, timestamptz, jsonb) from public, anon;
grant execute on function public.campaign_cost_summary(uuid, timestamptz, timestamptz, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Escritura de tarifas desde /admin (solo service_role: organization-integrations-api)
-- ---------------------------------------------------------------------------

-- p_changes: [{countryCodes: [..]} | {market: "Rest of Latin America"}, prices: {marketing?, utility?, authentication?, service?}]
-- Solo cambia lo que difiere de la tarifa vigente: cierra la fila e inserta otra. Devuelve las filas nuevas.
create or replace function public.admin_set_whatsapp_prices(
    p_changes jsonb,
    p_reason text,
    p_source text,
    p_actor uuid,
    p_actor_email text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_change jsonb;
    v_countries text[];
    v_country text;
    v_category text;
    v_price numeric;
    v_current public.whatsapp_message_prices%rowtype;
    v_count integer := 0;
    v_now timestamptz := now();
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_source not in ('manual', 'meta_csv') then
        raise exception 'invalid source %', p_source using errcode = '22023';
    end if;
    if char_length(btrim(coalesce(p_reason, ''))) < 4 then
        raise exception 'reason required' using errcode = '22023';
    end if;
    if jsonb_typeof(p_changes) <> 'array' then
        raise exception 'changes must be an array' using errcode = '22023';
    end if;

    for v_change in select * from jsonb_array_elements(p_changes) loop
        if v_change ? 'market' then
            select array_agg(c.country_code) into v_countries
            from public.whatsapp_pricing_countries c
            where c.meta_market = v_change ->> 'market';
            if v_countries is null then
                raise exception 'unknown market %', v_change ->> 'market' using errcode = '22023';
            end if;
        else
            select array_agg(x) into v_countries
            from jsonb_array_elements_text(coalesce(v_change -> 'countryCodes', '[]'::jsonb)) x;
            if v_countries is null or exists (
                select 1 from unnest(v_countries) u
                where not exists (select 1 from public.whatsapp_pricing_countries c where c.country_code = u)
            ) then
                raise exception 'unknown country in %', v_change -> 'countryCodes' using errcode = '22023';
            end if;
        end if;

        foreach v_country in array v_countries loop
            foreach v_category in array array['marketing', 'utility', 'authentication', 'service'] loop
                continue when not (coalesce(v_change -> 'prices', '{}'::jsonb) ? v_category);
                continue when jsonb_typeof(v_change -> 'prices' -> v_category) is distinct from 'number';
                v_price := round((v_change -> 'prices' ->> v_category)::numeric, 6);
                if v_price < 0 or v_price >= 10 then
                    raise exception 'price out of range for %/%', v_country, v_category using errcode = '22023';
                end if;

                select * into v_current
                from public.whatsapp_message_prices
                where country_code = v_country and category = v_category and superseded_at is null
                for update;

                continue when found and v_current.price_usd = v_price;

                if found then
                    update public.whatsapp_message_prices set superseded_at = v_now where id = v_current.id;
                end if;

                insert into public.whatsapp_message_prices (
                    country_code, category, price_usd, effective_from, source, reason, created_by, created_by_email
                ) values (
                    v_country, v_category, v_price, v_now, p_source, left(btrim(p_reason), 500), p_actor, coalesce(p_actor_email, '')
                );
                v_count := v_count + 1;
            end loop;
        end loop;
    end loop;

    return v_count;
end;
$$;

revoke all on function public.admin_set_whatsapp_prices(jsonb, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_whatsapp_prices(jsonb, text, text, uuid, text) to service_role;
