CREATE TABLE occupancy.tenants (
    organization_id text NOT NULL REFERENCES occupancy.organizations,
    id text NOT NULL,
    name text NOT NULL,
    PRIMARY KEY (organization_id, id)
);

CREATE TABLE occupancy.leases (
    facility_id text NOT NULL,
    id text NOT NULL,
    organization_id text NOT NULL,
    tenant_id text NOT NULL,
    unit_number text NOT NULL,
    starts_on date NOT NULL,
    ends_on date,
    status text NOT NULL CHECK (status IN ('active', 'ended')),
    balance_cents integer,
    balance_source text,
    balance_as_of date,
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
    CHECK (num_nonnulls(balance_cents, balance_source, balance_as_of) IN (0, 3)),
    PRIMARY KEY (facility_id, id),
    FOREIGN KEY (organization_id, facility_id) REFERENCES occupancy.facilities (organization_id, id),
    FOREIGN KEY (organization_id, tenant_id) REFERENCES occupancy.tenants,
    FOREIGN KEY (facility_id, unit_number) REFERENCES occupancy.units
);

CREATE INDEX leases_by_tenant ON occupancy.leases (organization_id, tenant_id);

ALTER TABLE occupancy.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupancy.leases ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_visible_leases ON occupancy.leases FOR SELECT TO occupancy_reader
    USING (EXISTS (
        SELECT 1 FROM occupancy.facilities WHERE facilities.id = leases.facility_id
    ));
CREATE POLICY read_visible_tenants ON occupancy.tenants FOR SELECT TO occupancy_reader
    USING (EXISTS (
        SELECT 1 FROM occupancy.leases
        WHERE leases.organization_id = tenants.organization_id AND leases.tenant_id = tenants.id
    ));
GRANT SELECT ON occupancy.tenants, occupancy.leases TO occupancy_reader;
