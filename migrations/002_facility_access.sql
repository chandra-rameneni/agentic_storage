ALTER TABLE occupancy.memberships DROP CONSTRAINT memberships_role_check;
ALTER TABLE occupancy.memberships ADD CONSTRAINT memberships_role_check
    CHECK (role IN ('read_only', 'facility_manager'));
ALTER TABLE occupancy.facilities ADD UNIQUE (organization_id, id);

CREATE TABLE occupancy.facility_assignments (
    operator_id text NOT NULL,
    organization_id text NOT NULL,
    facility_id text NOT NULL,
    PRIMARY KEY (operator_id, organization_id, facility_id),
    FOREIGN KEY (operator_id, organization_id) REFERENCES occupancy.memberships ON DELETE CASCADE,
    FOREIGN KEY (organization_id, facility_id) REFERENCES occupancy.facilities (organization_id, id) ON DELETE CASCADE
);

ALTER TABLE occupancy.facility_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_own_facility_assignments ON occupancy.facility_assignments FOR SELECT TO occupancy_reader
    USING (operator_id = current_setting('occupancy.operator_id', true));
GRANT SELECT ON occupancy.facility_assignments TO occupancy_reader;

ALTER POLICY read_member_facilities ON occupancy.facilities USING (EXISTS (
    SELECT 1 FROM occupancy.memberships AS member
    WHERE member.organization_id = facilities.organization_id AND (
        member.role = 'read_only' OR EXISTS (
            SELECT 1 FROM occupancy.facility_assignments AS assignment
            WHERE assignment.organization_id = member.organization_id
              AND assignment.operator_id = member.operator_id
              AND assignment.facility_id = facilities.id
        )
    )
));
