export function resolvedPart<T>(request:(path:string,body?:object)=>Promise<Response>,args:(id:string)=>{gateway_id:string;template_id:string},item:{id:string;status:string},part:T):Promise<T>
