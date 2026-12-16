-- Improve marriage RLS policy performance and avoid overlapping admin SELECT policies.
DROP POLICY IF EXISTS marriage_profiles_insert ON public.marriage_member_profiles;
CREATE POLICY marriage_profiles_insert ON public.marriage_member_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.marriage_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.status = 'approved'
        AND (
          (m.gender = 'female' AND avatar = ANY (ARRAY['👩🏻','👩🏼','👩🏽‍🦱','🧕🏻','🧕🏽']))
          OR
          (m.gender = 'male' AND avatar = ANY (ARRAY['👨🏻','👨🏽‍🦱','🧑🏻','🧔🏻','👨🏼']))
        )
    )
  );

DROP POLICY IF EXISTS marriage_profiles_update ON public.marriage_member_profiles;
CREATE POLICY marriage_profiles_update ON public.marriage_member_profiles
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.marriage_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.status = 'approved'
        AND (
          (m.gender = 'female' AND avatar = ANY (ARRAY['👩🏻','👩🏼','👩🏽‍🦱','🧕🏻','🧕🏽']))
          OR
          (m.gender = 'male' AND avatar = ANY (ARRAY['👨🏻','👨🏽‍🦱','🧑🏻','🧔🏻','👨🏼']))
        )
    )
  );

DROP POLICY IF EXISTS marriage_members_insert_own ON public.marriage_members;
CREATE POLICY marriage_members_insert_own ON public.marriage_members
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND vip_women_access = false
    AND vip_men_access = false
  );

DROP POLICY IF EXISTS marriage_members_read_own_or_admin ON public.marriage_members;
CREATE POLICY marriage_members_read_own_or_admin ON public.marriage_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_5edma_admin());

DROP POLICY IF EXISTS marriage_likes_self_delete ON public.marriage_request_likes;
CREATE POLICY marriage_likes_self_delete ON public.marriage_request_likes
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS marriage_likes_self_insert ON public.marriage_request_likes;
CREATE POLICY marriage_likes_self_insert ON public.marriage_request_likes
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.marriage_members m
      WHERE m.user_id = (SELECT auth.uid()) AND m.status = 'approved'
    )
    AND public.marriage_viewer_can_access_request(request_id)
  );

DROP POLICY IF EXISTS marriage_packages_read ON public.marriage_vip_packages;
CREATE POLICY marriage_packages_read ON public.marriage_vip_packages
  FOR SELECT TO authenticated
  USING (
    public.is_5edma_admin()
    OR (
      active = true
      AND EXISTS (
        SELECT 1 FROM public.marriage_members m
        WHERE m.user_id = (SELECT auth.uid()) AND m.status = 'approved'
      )
    )
  );

DROP POLICY IF EXISTS marriage_subscriptions_read_own_or_admin ON public.marriage_vip_subscriptions;
CREATE POLICY marriage_subscriptions_read_own_or_admin ON public.marriage_vip_subscriptions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_5edma_admin());

DROP POLICY IF EXISTS marriage_requests_admin_manage ON public.marriage_requests;
CREATE POLICY marriage_requests_admin_insert ON public.marriage_requests
  FOR INSERT TO authenticated WITH CHECK (public.is_5edma_admin());
CREATE POLICY marriage_requests_admin_update ON public.marriage_requests
  FOR UPDATE TO authenticated USING (public.is_5edma_admin()) WITH CHECK (public.is_5edma_admin());
CREATE POLICY marriage_requests_admin_delete ON public.marriage_requests
  FOR DELETE TO authenticated USING (public.is_5edma_admin());

DROP POLICY IF EXISTS marriage_packages_admin_manage ON public.marriage_vip_packages;
CREATE POLICY marriage_packages_admin_insert ON public.marriage_vip_packages
  FOR INSERT TO authenticated WITH CHECK (public.is_5edma_admin());
CREATE POLICY marriage_packages_admin_update ON public.marriage_vip_packages
  FOR UPDATE TO authenticated USING (public.is_5edma_admin()) WITH CHECK (public.is_5edma_admin());
CREATE POLICY marriage_packages_admin_delete ON public.marriage_vip_packages
  FOR DELETE TO authenticated USING (public.is_5edma_admin());

DROP POLICY IF EXISTS marriage_subscriptions_admin_manage ON public.marriage_vip_subscriptions;
CREATE POLICY marriage_subscriptions_admin_insert ON public.marriage_vip_subscriptions
  FOR INSERT TO authenticated WITH CHECK (public.is_5edma_admin());
CREATE POLICY marriage_subscriptions_admin_update ON public.marriage_vip_subscriptions
  FOR UPDATE TO authenticated USING (public.is_5edma_admin()) WITH CHECK (public.is_5edma_admin());
CREATE POLICY marriage_subscriptions_admin_delete ON public.marriage_vip_subscriptions
  FOR DELETE TO authenticated USING (public.is_5edma_admin());
