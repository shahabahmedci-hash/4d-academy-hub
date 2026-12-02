CREATE OR REPLACE FUNCTION public.delete_class_safely(_class_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.is_admin() OR public.is_co_admin()) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  PERFORM 1 FROM public.classes WHERE id = _class_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Class not found';
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance WHERE class_id = _class_id)
     OR EXISTS (SELECT 1 FROM public.teacher_attendance WHERE class_id = _class_id) THEN
    RAISE EXCEPTION 'This class has attendance records. Its history must be kept; cancel future classes instead.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.class_sessions
    WHERE class_id = _class_id AND session_date < CURRENT_DATE
  ) THEN
    RAISE EXCEPTION 'This class has past scheduled sessions. Its history must be kept; cancel future classes instead.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.class_schedules
    WHERE class_id = _class_id AND effective_from < CURRENT_DATE
  ) THEN
    RAISE EXCEPTION 'This class has historical timetable periods. Its history must be kept; cancel future classes instead.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.schedule_exceptions
    WHERE class_id = _class_id AND (date < CURRENT_DATE OR new_date < CURRENT_DATE)
  ) THEN
    RAISE EXCEPTION 'This class has past schedule exceptions. Its history must be kept; cancel future classes instead.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.assignments WHERE class_id = _class_id) THEN
    RAISE EXCEPTION 'This class has assignments. Keep the class and cancel future classes to preserve them.';
  END IF;

  DELETE FROM public.class_enrollments WHERE class_id = _class_id;
  DELETE FROM public.teacher_classes WHERE class_id = _class_id;
  DELETE FROM public.classes WHERE id = _class_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_class_safely(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_class_safely(uuid) TO authenticated, service_role;