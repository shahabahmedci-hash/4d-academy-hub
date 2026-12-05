CREATE OR REPLACE FUNCTION public.delete_class_safely(_class_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  blocker_table text;
  blocker_constraint text;
BEGIN
  IF NOT (public.is_admin() OR public.is_co_admin()) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  PERFORM 1 FROM public.classes WHERE id = _class_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Class not found';
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance WHERE class_id = _class_id) THEN
    RAISE EXCEPTION 'Cannot delete this class: student attendance records exist. Attendance history must be preserved.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.teacher_attendance WHERE class_id = _class_id) THEN
    RAISE EXCEPTION 'Cannot delete this class: teacher attendance records exist. Attendance history must be preserved.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.assignments WHERE class_id = _class_id) THEN
    RAISE EXCEPTION 'Cannot delete this class: assignments are linked to it. Keep the class to preserve assignments and submissions.';
  END IF;

  -- These links and scheduling rows belong only to this class.
  DELETE FROM public.class_enrollments WHERE class_id = _class_id;
  DELETE FROM public.teacher_classes WHERE class_id = _class_id;

  -- Exception and schedule triggers may regenerate session rows; remove sessions last.
  DELETE FROM public.schedule_exceptions WHERE class_id = _class_id;
  DELETE FROM public.class_schedules WHERE class_id = _class_id;
  DELETE FROM public.class_sessions WHERE class_id = _class_id;

  -- Unknown or newly-added protected references still block deletion; name the blocker.
  BEGIN
    DELETE FROM public.classes WHERE id = _class_id;
  EXCEPTION WHEN foreign_key_violation THEN
    GET STACKED DIAGNOSTICS
      blocker_table = TABLE_NAME,
      blocker_constraint = CONSTRAINT_NAME;
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = format(
        'Cannot delete this class because protected records remain in %s (constraint %s).',
        COALESCE(blocker_table, 'a related table'),
        COALESCE(blocker_constraint, 'foreign key')
      );
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_class_safely(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_class_safely(uuid) TO authenticated, service_role;