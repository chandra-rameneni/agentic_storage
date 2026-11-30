CREATE TABLE occupancy.organizations (
    id text PRIMARY KEY,
    name text NOT NULL
);

CREATE TABLE occupancy.memberships (
    operator_id text NOT NULL,
    organization_id text NOT NULL REFERENCES occupancy.organizations,
    role text NOT NULL CHECK (role = 'read_only'),
    PRIMARY KEY (operator_id, organization_id)
);

CREATE TABLE occupancy.facilities (
    id text PRIMARY KEY,
    organization_id text NOT NULL REFERENCES occupancy.organizations,
    name text NOT NULL
);

CREATE TABLE occupancy.units (
    facility_id text NOT NULL REFERENCES occupancy.facilities,
    unit_number text NOT NULL,
    status text NOT NULL CHECK (status IN ('vacant', 'occupied', 'reserved', 'out_of_service')),
    PRIMARY KEY (facility_id, unit_number)
);

ALTER TABLE occupancy.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupancy.facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupancy.units ENABLE ROW LEVEL SECURITY;

CREATE POLICY read_own_memberships ON occupancy.memberships FOR SELECT TO occupancy_reader
    USING (operator_id = current_setting('occupancy.operator_id', true));

CREATE POLICY read_member_facilities ON occupancy.facilities FOR SELECT TO occupancy_reader
    USING (organization_id IN (SELECT organization_id FROM occupancy.memberships));

CREATE POLICY read_member_units ON occupancy.units FOR SELECT TO occupancy_reader
    USING (EXISTS (
        SELECT 1 FROM occupancy.facilities AS facility WHERE facility.id = units.facility_id
    ));

GRANT USAGE ON SCHEMA occupancy TO occupancy_reader;
GRANT SELECT ON occupancy.memberships, occupancy.facilities, occupancy.units TO occupancy_reader;
