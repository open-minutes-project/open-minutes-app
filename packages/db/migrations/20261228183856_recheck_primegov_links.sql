-- PrimeGov sends HEAD requests for its documents to an error page that answers
-- 200, so the link check recorded working documents as moved there. Makes them
-- due again, now that it confirms redirects with GET.
UPDATE link_check
SET
  status = 'unchecked',
  final_url = NULL,
  detail = NULL,
  http_status = NULL,
  checked_at = NULL
WHERE status = 'moved' AND final_url LIKE 'https://%.primegov.com/Errors/NotFound';
