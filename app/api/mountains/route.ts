import {runtimeEnv} from "../../../lib/live-store";
import {mountainSnapshot,refreshMountainFeeds} from "../../../lib/mountain-store";
export const dynamic="force-dynamic";

export async function GET(){
  const headers={"Cache-Control":"public, max-age=20"};
  try{
    const db=runtimeEnv().DB;
    if(db)await refreshMountainFeeds(db);
    return Response.json(await mountainSnapshot(db||null),{headers});
  }catch{
    const fallback=await mountainSnapshot(null);
    return Response.json({...fallback,message:"Live mountain sources are temporarily unavailable. Static rescue locations and official source links remain available."},{headers:{"Cache-Control":"no-store"}});
  }
}
