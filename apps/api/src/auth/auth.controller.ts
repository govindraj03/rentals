import { Body, Controller, Get, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { hasContact } from '../agents/privacy-guard';
import { Limit } from '../common/limits';
import { text, Valid } from '../common/validate';
import { CITIES } from '../properties/cities';
import { type AppRequest, Me, Public, SignedIn } from './access';
import { AuthService } from './auth.service';
import { Sessions, type SessionUser } from './sessions';

const email = z.string({ error: 'Enter your email.' }).trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.'));
const password = z.string({ error: 'Choose a password.' }).min(10, 'Use at least 10 characters for your password.').max(200, 'That password is too long.');
export const phone = z.string({ error: 'Enter your mobile number.' })
  .transform((s) => s.replace(/[\s-]/g, '').replace(/^(\+?91(?=\d{10}$)|0)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number.'));

// Others see a first name before a visit is confirmed.
const name = text('your name', 2, 80).refine((s) => !hasContact(s), 'Leave phone numbers and emails out of your name.');
export const SignUp = z.strictObject({ name, email, phone, password });
/** What an owner says about their first home while registering. It is saved as a draft. */
const FirstHome = z.strictObject({
  name: text('the name of your home', 2, 80).refine((s) => !hasContact(s), 'Leave out phone numbers and emails. Yours is shared once a visit is confirmed.'),
  city: z.enum(Object.keys(CITIES), { error: 'Choose a city from the list.' }),
  locality: z.string({ error: 'Choose a locality.' }).min(1, 'Choose a locality.').max(60),
  genderType: z.enum(['MEN', 'WOMEN', 'COLIVING'], { error: 'Choose who can stay.' }),
  statedBeds: z.number({ error: 'Enter the number of beds.' }).int('Enter a whole number of beds.').min(1, 'Enter how many beds there are.').max(2000, 'That is too many beds for one home.'),
}).refine((h) => CITIES[h.city]?.areas.includes(h.locality), { path: ['locality'], message: 'Choose a locality in that city.' });
const OwnerSignUp = SignUp.extend({ home: FirstHome.optional() });
export type FirstHome = z.infer<typeof FirstHome>;
const Profile = SignUp.pick({ name: true, phone: true });
const NewPassword = z.strictObject({ current: z.string({ error: 'Enter your current password.' }).min(1, 'Enter your current password.').max(200), password });
const LogIn = z.strictObject({ email, password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(200) });
const Forgot = z.strictObject({ email });
const Reset = z.strictObject({ token: z.string().min(20).max(100), password });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: Sessions) {}

  @Public()
  @Get('me')
  me(@Me() user?: SessionUser) {
    return { user: user ?? null };
  }

  @SignedIn()
  @Put('profile')
  profile(@Me() me: SessionUser, @Body(new Valid(Profile)) body: z.infer<typeof Profile>) { return this.auth.saveProfile(me.id, body); }

  @SignedIn()
  @Limit(10, 15)
  @HttpCode(200)
  @Post('password')
  async newPassword(@Me() me: SessionUser, @Body(new Valid(NewPassword)) body: z.infer<typeof NewPassword>, @Res({ passthrough: true }) res: Response) {
    await this.auth.changePassword(res, me.id, body.current, body.password);
    return { ok: true };
  }

  // The address decides the kind of account. A role is never read from the request.
  @Public()
  @Limit(10, 60)
  @Post('signup/tenant')
  tenant(@Body(new Valid(SignUp)) body: z.infer<typeof SignUp>, @Res({ passthrough: true }) res: Response) {
    return this.auth.signUp(res, 'TENANT', body);
  }

  @Public()
  @Limit(10, 60)
  @Post('signup/owner')
  owner(@Body(new Valid(OwnerSignUp)) { home, ...body }: z.infer<typeof OwnerSignUp>, @Res({ passthrough: true }) res: Response) {
    return this.auth.signUp(res, 'OWNER', body, home);
  }

  @Public()
  @Limit(20, 5)
  @HttpCode(200)
  @Post('login')
  logIn(@Body(new Valid(LogIn)) body: z.infer<typeof LogIn>, @Res({ passthrough: true }) res: Response) {
    return this.auth.logIn(res, body.email, body.password);
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logOut(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    await this.sessions.end(res, req.cookies?.[Sessions.COOKIE]);
    return { ok: true };
  }

  @Public()
  @Limit(5, 15)
  @HttpCode(200)
  @Post('forgot-password')
  async forgot(@Body(new Valid(Forgot)) body: z.infer<typeof Forgot>) {
    await this.auth.forgot(body.email);
    return { ok: true };
  }

  @Public()
  @Limit(10, 15)
  @HttpCode(200)
  @Post('reset-password')
  async reset(@Body(new Valid(Reset)) body: z.infer<typeof Reset>) {
    await this.auth.reset(body.token, body.password);
    return { ok: true };
  }
}
