DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'occupancy_setup') THEN
        CREATE ROLE occupancy_setup NOLOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
END $$;

ALTER TABLE occupancy.memberships DROP CONSTRAINT memberships_role_check;
ALTER TABLE occupancy.memberships ADD CONSTRAINT memberships_role_check
    CHECK (role IN ('owner', 'read_only', 'facility_manager'));
ALTER TABLE occupancy.memberships ADD COLUMN access_scope text NOT NULL DEFAULT 'organization';
UPDATE occupancy.memberships SET access_scope = 'facility' WHERE role = 'facility_manager';
ALTER TABLE occupancy.memberships ADD CONSTRAINT memberships_access_scope_check
    CHECK (access_scope IN ('organization', 'facility') AND
        (role <> 'facility_manager' OR access_scope = 'facility') AND
        (role <> 'owner' OR access_scope = 'organization'));

ALTER POLICY read_member_facilities ON occupancy.facilities USING (EXISTS (
    SELECT 1 FROM occupancy.memberships AS member
    WHERE member.organization_id = facilities.organization_id AND (
        member.access_scope = 'organization' OR EXISTS (
            SELECT 1 FROM occupancy.facility_assignments AS assignment
            WHERE assignment.organization_id = member.organization_id
              AND assignment.operator_id = member.operator_id
              AND assignment.facility_id = facilities.id
        )
    )
));

CREATE TABLE occupancy.unit_types (
    facility_id text NOT NULL REFERENCES occupancy.facilities,
    id text NOT NULL,
    name text NOT NULL,
    PRIMARY KEY (facility_id, id)
);
CREATE UNIQUE INDEX unit_type_name_per_facility ON occupancy.unit_types (facility_id, lower(name));
ALTER TABLE occupancy.units ADD COLUMN unit_type_id text;
ALTER TABLE occupancy.units ADD FOREIGN KEY (facility_id, unit_type_id)
    REFERENCES occupancy.unit_types (facility_id, id);
ALTER TABLE occupancy.unit_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_visible_unit_types ON occupancy.unit_types FOR SELECT TO occupancy_reader
    USING (EXISTS (SELECT 1 FROM occupancy.facilities WHERE facilities.id = unit_types.facility_id));
GRANT SELECT ON occupancy.unit_types TO occupancy_reader;

CREATE TABLE occupancy.setup_eligible_operators (operator_id text PRIMARY KEY);
CREATE TABLE occupancy.setup_drafts (
    operator_id text PRIMARY KEY REFERENCES occupancy.setup_eligible_operators,
    draft jsonb NOT NULL,
    revision text NOT NULL,
    published_organization_id text UNIQUE REFERENCES occupancy.organizations
);
CREATE TABLE occupancy.staff_invitations (
    token_hash bytea PRIMARY KEY,
    organization_id text NOT NULL REFERENCES occupancy.organizations,
    facility_id text,
    email text NOT NULL CHECK (email = lower(email)),
    role text NOT NULL CHECK (role IN ('facility_manager', 'read_only')),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    accepted_operator_id text,
    FOREIGN KEY (organization_id, facility_id) REFERENCES occupancy.facilities (organization_id, id),
    UNIQUE (organization_id, email),
    CHECK (role <> 'facility_manager' OR facility_id IS NOT NULL)
);

CREATE FUNCTION occupancy.can_start_setup(p_operator text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM occupancy.setup_eligible_operators WHERE operator_id = p_operator)
       AND NOT EXISTS (
           SELECT 1 FROM occupancy.setup_drafts
           WHERE operator_id = p_operator AND published_organization_id IS NOT NULL
       )
$$;

CREATE FUNCTION occupancy.has_setup_membership(p_operator text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM occupancy.memberships WHERE operator_id = p_operator)
$$;

CREATE FUNCTION occupancy.get_setup_draft(p_operator text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT draft FROM occupancy.setup_drafts
    WHERE operator_id = p_operator AND published_organization_id IS NULL
$$;

CREATE FUNCTION occupancy.save_setup_draft(p_operator text, p_draft jsonb, p_revision text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM occupancy.setup_eligible_operators WHERE operator_id = p_operator) THEN
        RAISE EXCEPTION 'Operator is not eligible for setup' USING ERRCODE = '42501';
    END IF;
    INSERT INTO occupancy.setup_drafts AS target (operator_id, draft, revision)
    VALUES (p_operator, p_draft, p_revision)
    ON CONFLICT (operator_id) DO UPDATE SET draft = excluded.draft, revision = excluded.revision
    WHERE target.published_organization_id IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Setup is already published' USING ERRCODE = '55000';
    END IF;
END
$$;

CREATE FUNCTION occupancy.publish_setup(p_operator text, p_revision text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    setup occupancy.setup_drafts%ROWTYPE;
    organization text;
    facility jsonb;
    facility_key text;
    facility_keys text[] := ARRAY[]::text[];
    unit_type jsonb;
    type_key text;
    staff jsonb;
    code text;
    invites jsonb := '[]'::jsonb;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM occupancy.setup_eligible_operators WHERE operator_id = p_operator) THEN
        RAISE EXCEPTION 'Operator is not eligible for setup' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO setup FROM occupancy.setup_drafts WHERE operator_id = p_operator FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF p_revision IS NOT NULL AND p_revision <> setup.revision THEN
        RAISE EXCEPTION 'The reviewed setup has changed' USING ERRCODE = '55000';
    END IF;
    IF setup.published_organization_id IS NOT NULL THEN
        RETURN jsonb_build_object('organizationId', setup.published_organization_id, 'staffInvites', invites);
    END IF;

    organization := 'org-' || gen_random_uuid()::text;
    INSERT INTO occupancy.organizations (id, name) VALUES (organization, setup.draft->>'name');
    INSERT INTO occupancy.memberships (operator_id, organization_id, role, access_scope)
        VALUES (p_operator, organization, 'owner', 'organization');
    FOR facility IN SELECT value FROM jsonb_array_elements(setup.draft->'facilities') LOOP
        facility_key := 'facility-' || gen_random_uuid()::text;
        facility_keys := array_append(facility_keys, facility_key);
        INSERT INTO occupancy.facilities (id, organization_id, name)
            VALUES (facility_key, organization, facility->>'name');
        FOR unit_type IN SELECT value FROM jsonb_array_elements(facility->'unitTypes') LOOP
            type_key := 'type-' || gen_random_uuid()::text;
            INSERT INTO occupancy.unit_types (facility_id, id, name)
                VALUES (facility_key, type_key, unit_type->>'name');
            INSERT INTO occupancy.units (facility_id, unit_number, status, unit_type_id)
                SELECT facility_key, value, 'vacant', type_key
                FROM jsonb_array_elements_text(unit_type->'units');
        END LOOP;
    END LOOP;

    FOR staff IN SELECT value FROM jsonb_array_elements(setup.draft->'staff') LOOP
        code := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
        INSERT INTO occupancy.staff_invitations (token_hash, organization_id, facility_id, email, role)
        VALUES (sha256(convert_to(code, 'UTF8')), organization,
            facility_keys[(staff->>'facilityIndex')::int + 1], staff->>'email', staff->>'role');
        invites := invites || jsonb_build_array(jsonb_build_object('email', staff->>'email', 'code', code));
    END LOOP;

    UPDATE occupancy.setup_drafts SET published_organization_id = organization WHERE operator_id = p_operator;
    RETURN jsonb_build_object('organizationId', organization, 'staffInvites', invites);
END
$$;

CREATE FUNCTION occupancy.accept_setup_invite(p_operator text, p_email text, p_code text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    invitation occupancy.staff_invitations%ROWTYPE;
BEGIN
    SELECT * INTO invitation FROM occupancy.staff_invitations
    WHERE token_hash = sha256(convert_to(p_code, 'UTF8')) AND accepted_operator_id IS NULL
      AND email = lower(p_email) AND expires_at > now()
    FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;

    INSERT INTO occupancy.memberships (operator_id, organization_id, role, access_scope)
    VALUES (p_operator, invitation.organization_id, invitation.role,
        CASE WHEN invitation.facility_id IS NULL THEN 'organization' ELSE 'facility' END)
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN false; END IF;
    IF invitation.facility_id IS NOT NULL THEN
        INSERT INTO occupancy.facility_assignments (operator_id, organization_id, facility_id)
            VALUES (p_operator, invitation.organization_id, invitation.facility_id);
    END IF;
    UPDATE occupancy.staff_invitations SET accepted_operator_id = p_operator
        WHERE token_hash = invitation.token_hash;
    RETURN true;
END
$$;

REVOKE ALL ON FUNCTION occupancy.can_start_setup(text), occupancy.has_setup_membership(text),
    occupancy.get_setup_draft(text), occupancy.save_setup_draft(text, jsonb, text),
    occupancy.publish_setup(text, text), occupancy.accept_setup_invite(text, text, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA occupancy TO occupancy_setup;
GRANT EXECUTE ON FUNCTION occupancy.can_start_setup(text), occupancy.has_setup_membership(text),
    occupancy.get_setup_draft(text), occupancy.save_setup_draft(text, jsonb, text),
    occupancy.publish_setup(text, text), occupancy.accept_setup_invite(text, text, text) TO occupancy_setup;
