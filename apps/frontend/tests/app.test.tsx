import {render,screen,waitFor,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {MemoryRouter} from "react-router-dom";
import {expect,test,vi} from "vitest";
import {App} from "../src/App";

const session=(role="USER")=>({user:{id:"u1",name:"Ada",email:"ada@example.test",role},accessToken:"test-token",expiresIn:900,tokenType:"Bearer"});
const empty={data:[],meta:{page:1,pageSize:12,total:0}};
function mockApi(handler:(path:string,init:RequestInit)=>unknown|Promise<unknown>,role="USER"){
  const fetcher=vi.fn(async(url:string,init:RequestInit={})=>{
    const path=String(url).replace(/^.*\/api\//,"/");
    const result=path==="/auth/login" || path==="/auth/register"?{data:session(role)}:await handler(path,init);
    return result instanceof Response?result:Response.json(result);
  });
  vi.stubGlobal("fetch",fetcher);
  return fetcher;
}
function open(path:string){
  render(<MemoryRouter initialEntries={[path]}><App/></MemoryRouter>);
  return userEvent.setup();
}
async function signIn(path="/events"){
  const user=open(path);
  await user.type(await screen.findByLabelText("Email"),"ada@example.test");
  await user.type(screen.getByLabelText("Password",{exact:true}),"example passphrase");
  await user.click(screen.getByRole("button",{name:"Sign in",exact:true}));
  return user;
}
test("protected pages require login and invalid credentials never reach the API",async()=>{
  const fetcher=mockApi(()=>empty);
  const user=open("/bookings");
  await user.click(await screen.findByRole("button",{name:"Sign in",exact:true}));
  expect(await screen.findByText("Enter a valid email address.")).toBeVisible();
  expect(screen.getByText("Enter your password.")).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});
test("registration validates the password, toggles visibility and creates a session",async()=>{
  const fetcher=mockApi(()=>empty);
  const user=open("/register");
  await user.type(await screen.findByLabelText("Name"),"Ada");
  await user.type(screen.getByLabelText("Email"),"ada@example.test");
  const password=screen.getByLabelText("Password",{exact:true});
  await user.type(password,"short");
  await user.click(screen.getByRole("button",{name:"Show password"}));
  expect(password).toHaveAttribute("type","text");
  await user.click(screen.getByRole("button",{name:"Create account",exact:true}));
  expect(await screen.findByText("Use at least 12 characters.")).toBeVisible();
  await user.type(password," and longer");
  await user.click(screen.getByRole("button",{name:"Create account",exact:true}));
  await screen.findByRole("link",{name:"My bookings"});
  expect(fetcher.mock.calls.some(([url])=>String(url).endsWith("/auth/register"))).toBe(true);
  expect(localStorage.length).toBe(0);
});
test("ordinary users cannot open admin tools and signing out clears the session",async()=>{
  mockApi(()=>empty);
  const user=await signIn("/admin/events");
  await screen.findByRole("link",{name:"My bookings"});
  expect(screen.queryByRole("link",{name:"Manage events"})).toBeNull();
  await user.click(screen.getByRole("button",{name:"Sign out"}));
  expect(await screen.findByRole("button",{name:"Sign in",exact:true})).toBeVisible();
});
test("an expired token clears the private view",async()=>{
  mockApi(()=>Response.json({error:{message:"Session expired"}},{status:401}));
  await signIn();
  expect(await screen.findByRole("button",{name:"Sign in",exact:true})).toBeVisible();
});
