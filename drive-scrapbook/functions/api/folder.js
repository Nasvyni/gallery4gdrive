// Cloudflare Pages Function: GET /api/folder?id=FOLDER_ID
// Needs the DRIVE_API_KEY environment variable (never hardcode it).
const API = 'https://www.googleapis.com/drive/v3/files';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': status === 200 ? 'public, max-age=60' : 'no-store',
    },
  });

async function drive(url) {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

export async function onRequestGet({ request, env }) {
  const key = env.DRIVE_API_KEY;
  if (!key) return json({ error: 'The server is missing DRIVE_API_KEY.' }, 500);

  const id = new URL(request.url).searchParams.get('id')?.trim();
  if (!id || !/^[\w-]{10,}$/.test(id)) return json({ error: 'Missing or invalid folder id.' }, 400);

  const files = [];
  let pageToken;
  try {
    for (let page = 0; page < 5; page++) { // up to 500 files
      const u = new URL(API);
      u.search = new URLSearchParams({
        q: `'${id}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
        fields: 'nextPageToken,files(id,name,mimeType,thumbnailLink,webViewLink)',
        pageSize: '100',
        orderBy: 'name',
        key,
        ...(pageToken && { pageToken }),
      });
      const { res, data } = await drive(u);
      if (!res.ok) {
        const msg = data?.error?.message || 'Google Drive request failed.';
        if (res.status === 404) return json({ error: "Folder not found. Check the link and that it's shared with “Anyone with the link”." }, 404);
        if (res.status === 403 || res.status === 401) return json({ error: `Drive refused the request (${msg}). Check that the folder is public and the API key can use the Drive API.` }, 403);
        if (res.status === 400) return json({ error: 'Drive did not accept that folder id.' }, 400);
        return json({ error: msg }, 502);
      }
      files.push(...data.files);
      if (!(pageToken = data.nextPageToken)) break;
    }

    // Folder name is nice-to-have; ignore failures.
    let name = '';
    try {
      const { res, data } = await drive(`${API}/${id}?fields=name&key=${encodeURIComponent(key)}`);
      if (res.ok) name = data.name || '';
    } catch {}

    return json({ id, name, files });
  } catch {
    return json({ error: 'Could not reach Google Drive. Please try again.' }, 502);
  }
}
