CREATE TABLE occupancy.platform_admins (operator_id text PRIMARY KEY);
CREATE TABLE occupancy.platform_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    actor text NOT NULL,
    action text NOT NULL,
    organization_id text NOT NULL REFERENCES occupancy.organizations,
    facility_id text,
    target text
);

ALTER TABLE occupancy.staff_invitations DROP CONSTRAINT staff_invitations_role_check;
ALTER TABLE occupancy.staff_invitations ADD CHECK (role IN ('owner', 'facility_manager', 'read_only'));
ALTER TABLE occupancy.staff_invitations ADD CHECK (role <> 'owner' OR facility_id IS NULL);

CREATE FUNCTION occupancy.is_platform_admin(p_actor text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM occupancy.platform_admins WHERE operator_id = p_actor)
$$;

CREATE FUNCTION occupancy.platform_state(p_actor text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT occupancy.is_platform_admin(p_actor) THEN
        RAISE EXCEPTION 'Platform admin required' USING ERRCODE = '42501';
    END IF;
    RETURN jsonb_build_object(
        'organizations', COALESCE((SELECT jsonb_agg(row_to_json(o) ORDER BY name, id) FROM occupancy.organizations o), '[]'),
        'facilities', COALESCE((SELECT jsonb_agg(row_to_json(f) ORDER BY name, id) FROM occupancy.facilities f), '[]'),
        'staff', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'email', email, 'organization_id', organization_id, 'role', role,
            'operator_id', accepted_operator_id, 'facility_id', facility_id, 'expires_at', expires_at
        ) ORDER BY email) FROM occupancy.staff_invitations), '[]'),
        'assignments', COALESCE((SELECT jsonb_agg(row_to_json(a) ORDER BY facility_id, operator_id)
            FROM occupancy.facility_assignments a), '[]'),
        'audit', COALESCE((SELECT jsonb_agg(row_to_json(a) ORDER BY id DESC)
            FROM (SELECT * FROM occupancy.platform_audit ORDER BY id DESC LIMIT 25) a), '[]')
    );
END
$$;

CREATE FUNCTION occupancy.platform_change(
    p_actor text, p_action text, p_org text, p_facility text, p_value text, p_role text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    code text;
    target text := p_value;
BEGIN
    IF NOT occupancy.is_platform_admin(p_actor) THEN
        RAISE EXCEPTION 'Platform admin required' USING ERRCODE = '42501';
    END IF;
    IF p_action = 'organization' THEN
        IF length(btrim(p_value)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid name' USING ERRCODE = '22023'; END IF;
        p_org := 'org-' || gen_random_uuid();
        p_facility := NULL;
        INSERT INTO occupancy.organizations (id, name) VALUES (p_org, btrim(p_value));
    ELSE
        IF NOT EXISTS (SELECT 1 FROM occupancy.organizations WHERE id = p_org) THEN
            RAISE EXCEPTION 'Invalid organization' USING ERRCODE = '22023';
        END IF;
        IF p_facility IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM occupancy.facilities WHERE organization_id = p_org AND id = p_facility
        ) THEN RAISE EXCEPTION 'Invalid facility' USING ERRCODE = '22023'; END IF;
        IF p_action = 'facility' THEN
            IF length(btrim(p_value)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid name' USING ERRCODE = '22023'; END IF;
            p_facility := 'facility-' || gen_random_uuid();
            INSERT INTO occupancy.facilities (id, organization_id, name) VALUES (p_facility, p_org, btrim(p_value));
        ELSIF p_action = 'invite' THEN
            IF length(p_value) > 254 OR p_value !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
                OR ((p_role, p_facility IS NULL) NOT IN (('owner', true), ('facility_manager', false))) THEN
                RAISE EXCEPTION 'Invalid invitation' USING ERRCODE = '22023';
            END IF;
            code := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
            INSERT INTO occupancy.staff_invitations (token_hash, organization_id, facility_id, email, role)
                VALUES (sha256(convert_to(code, 'UTF8')), p_org, p_facility, lower(p_value), p_role);
        ELSIF p_action IN ('assign', 'revoke') THEN
            IF p_facility IS NULL OR NOT EXISTS (
                SELECT 1 FROM occupancy.memberships
                WHERE organization_id = p_org AND operator_id = p_value AND access_scope = 'facility'
            ) THEN RAISE EXCEPTION 'Invalid assignment' USING ERRCODE = '22023'; END IF;
            IF p_action = 'assign' THEN
                INSERT INTO occupancy.facility_assignments (operator_id, organization_id, facility_id)
                    VALUES (p_value, p_org, p_facility) ON CONFLICT DO NOTHING;
            ELSE
                DELETE FROM occupancy.facility_assignments
                    WHERE operator_id = p_value AND organization_id = p_org AND facility_id = p_facility;
            END IF;
            IF NOT FOUND THEN RETURN NULL; END IF;
        ELSE
            RAISE EXCEPTION 'Invalid action' USING ERRCODE = '22023';
        END IF;
    END IF;
    INSERT INTO occupancy.platform_audit (actor, action, organization_id, facility_id, target)
        VALUES (p_actor, p_action, p_org, p_facility, target);
    RETURN code;
END
$$;

REVOKE ALL ON FUNCTION occupancy.is_platform_admin(text), occupancy.platform_state(text),
    occupancy.platform_change(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION occupancy.is_platform_admin(text), occupancy.platform_state(text),
    occupancy.platform_change(text, text, text, text, text, text) TO occupancy_setup;
