ALTER TABLE occupancy.organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_owned_organizations ON occupancy.organizations FOR SELECT TO occupancy_reader
    USING (EXISTS (
        SELECT 1 FROM occupancy.memberships AS member
        WHERE member.organization_id = organizations.id AND member.role = 'owner'
    ));
GRANT SELECT ON occupancy.organizations TO occupancy_reader;

CREATE POLICY read_owned_tenants ON occupancy.tenants FOR SELECT TO occupancy_reader
    USING (EXISTS (
        SELECT 1 FROM occupancy.organizations WHERE organizations.id = tenants.organization_id
    ));
