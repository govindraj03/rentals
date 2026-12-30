import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { Me, Only } from '../auth/access';
import type { SessionUser } from '../auth/sessions';
import { hasContact } from '../agents/privacy-guard';
import { Limit } from '../common/limits';
import { isoDate, paise, text, today, Valid } from '../common/validate';
import { OwnerService } from './owner.service';
import { CITIES } from './cities';

const name = text('the name of your home', 2, 80);
const long = (label: string, max: number) => z.string().trim().max(max, `Keep ${label} under ${max} characters.`);
const Create = z.strictObject({ name });
const nearby = z.array(text('the nearby place', 2, 60)).max(8, 'Name up to 8 nearby places.');
// Blank answers are fine in a draft. Submitting checks that nothing is missing.
const Details = z.strictObject({
  name, description: long('the description', 1500), address: long('the address', 300),
  city: z.enum(['', ...Object.keys(CITIES)], { error: 'Choose a city from the list.' }), locality: z.string().max(60),
  pinCode: z.string().trim().regex(/^(|[1-9]\d{5})$/, 'Enter a 6-digit PIN code.'),
  kind: z.enum(['PG', 'HOSTEL', 'BHK1', 'BHK2', 'BHK3', 'HOUSE']).optional(), furnishing: z.enum(['FULL', 'SEMI', 'NONE']).nullable().optional(), nearby: nearby.optional(),
  genderType: z.enum(['MEN', 'WOMEN', 'COLIVING']).nullable(), food: z.enum(['NONE', 'VEG', 'BOTH']).nullable(),
  amenities: z.array(text('the amenity', 2, 40)).max(20), houseRules: long('the house rules', 1000),
  noticeDays: z.number({ error: 'Enter the notice period in days.' }).int().min(0, 'Enter the notice period in days.').max(90, 'The notice period can’t be over 90 days.'),
}).superRefine((d, ctx) => {
  // Everyone can read these. The owner's number is shared only once a visit is confirmed.
  for (const [key, words] of Object.entries({ name: d.name, description: d.description, address: d.address, houseRules: d.houseRules, nearby: (d.nearby ?? []).join('; ') })) {
    if (hasContact(words)) ctx.addIssue({ code: 'custom', path: [key], message: 'Leave out phone numbers and emails. Yours is shared once a visit is confirmed.' });
  }
  const city = CITIES[d.city];
  if (d.locality && !city?.areas.includes(d.locality)) ctx.addIssue({ code: 'custom', path: ['locality'], message: city ? `Choose a locality in ${d.city}.` : 'Choose the city first.' });
  if (d.pinCode && city && !d.pinCode.startsWith(city.pin)) ctx.addIssue({ code: 'custom', path: ['pinCode'], message: `PIN codes in ${d.city} start with ${city.pin}.` });
});
const beds = z.number({ error: 'Enter the number of beds.' }).int('Enter a whole number of beds.').max(200, 'That is too many beds for one room type.');
const Rooms = z.strictObject({ rooms: z.array(z.strictObject({
  id: z.string().optional(), sharing: z.number().int().min(1).max(4), ac: z.boolean(), attachedBathroom: z.boolean(),
  rentPaise: paise('the monthly rent per bed', 100_00), depositPaise: paise('the deposit', 0),
  totalBeds: beds.min(1, 'Enter how many beds there are.'), availableBeds: beds.min(0, 'Enter how many beds are free.'),
  /** The free count when the form was opened, so saving a new rent can't undo a move-in that happened meanwhile. */
  seenBeds: z.number().int().optional(),
}).refine((r) => r.availableBeds <= r.totalBeds, { path: ['availableBeds'], message: 'Free beds can’t be more than total beds.' })).max(12, 'Use up to 12 room types.') });
const BedChange = z.strictObject({ change: z.union([z.literal(1), z.literal(-1)]) });
const Soon = z.strictObject({ freeOn: isoDate('the date').refine((d) => d > today() && d <= today(365), 'Choose a date in the next 12 months.') });
const Charges = z.strictObject({ charges: z.array(z.strictObject({
  name: text('what the charge is for', 2, 60), amountPaise: paise('the amount'), compulsory: z.boolean(), frequency: z.enum(['MONTHLY', 'ONE_TIME']),
})).max(20, 'Use up to 20 charges.') });
const PhotoForm = z.strictObject({ takenOn: isoDate('the date the photo was taken').refine((d) => d <= today(), 'The photo date can’t be in the future.') });
const LicenceForm = z.strictObject({
  number: text('the licence number', 3, 60),
  expiresOn: isoDate('the expiry date').refine((d) => d >= today(), 'This licence has expired. Upload the renewed one.'),
});
const LicenceKind = z.enum(['TRADE', 'FSSAI', 'FIRE'], { error: 'Choose a licence type.' });

export type DetailsInput = z.infer<typeof Details>;
export type RoomsInput = z.infer<typeof Rooms>['rooms'];
export type ChargesInput = z.infer<typeof Charges>['charges'];

const Upload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5, fieldSize: 1000 } }));
function need(file?: Express.Multer.File) {
  if (!file?.buffer.length) throw new BadRequestException({ message: 'Choose a file.', fields: { file: 'Choose a file.' } });
  return file.buffer;
}

@Only('OWNER')
@Controller('owner/properties')
export class OwnerController {
  constructor(private readonly owner: OwnerService) {}

  @Get()
  list(@Me() me: SessionUser) { return this.owner.list(me.id); }

  @Post()
  create(@Me() me: SessionUser, @Body(new Valid(Create)) body: z.infer<typeof Create>) { return this.owner.create(me.id, body.name); }

  @Get(':id')
  get(@Me() me: SessionUser, @Param('id') id: string) { return this.owner.get(me.id, id); }

  @Put(':id/details')
  details(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Details)) body: DetailsInput) { return this.owner.saveDetails(me.id, id, body); }

  @Put(':id/rooms')
  rooms(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Rooms)) body: z.infer<typeof Rooms>) { return this.owner.saveRooms(me.id, id, body.rooms); }

  @HttpCode(200)
  @Post(':id/rooms/:roomId/beds')
  beds(@Me() me: SessionUser, @Param('id') id: string, @Param('roomId') roomId: string, @Body(new Valid(BedChange)) body: z.infer<typeof BedChange>) {
    return this.owner.changeBeds(me.id, id, roomId, body.change);
  }

  @Post(':id/rooms/:roomId/openings')
  addOpening(@Me() me: SessionUser, @Param('id') id: string, @Param('roomId') roomId: string, @Body(new Valid(Soon)) body: z.infer<typeof Soon>) {
    return this.owner.addOpening(me.id, id, roomId, body.freeOn);
  }

  @Delete(':id/openings/:openingId')
  removeOpening(@Me() me: SessionUser, @Param('id') id: string, @Param('openingId') openingId: string) { return this.owner.endOpening(me.id, id, openingId, false); }

  @HttpCode(200)
  @Post(':id/openings/:openingId/vacated')
  vacated(@Me() me: SessionUser, @Param('id') id: string, @Param('openingId') openingId: string) { return this.owner.endOpening(me.id, id, openingId, true); }

  @Put(':id/charges')
  charges(@Me() me: SessionUser, @Param('id') id: string, @Body(new Valid(Charges)) body: z.infer<typeof Charges>) { return this.owner.saveCharges(me.id, id, body.charges); }

  @Limit(60, 10)
  @Post(':id/photos')
  @Upload()
  photo(@Me() me: SessionUser, @Param('id') id: string, @UploadedFile() file: Express.Multer.File | undefined, @Body(new Valid(PhotoForm)) body: z.infer<typeof PhotoForm>) {
    return this.owner.addPhoto(me.id, id, need(file), body.takenOn);
  }

  @Delete(':id/photos/:photoId')
  removePhoto(@Me() me: SessionUser, @Param('id') id: string, @Param('photoId') photoId: string) { return this.owner.removePhoto(me.id, id, photoId); }

  @Limit(30, 10)
  @Put(':id/licences/:type')
  @Upload()
  licence(
    @Me() me: SessionUser, @Param('id') id: string, @Param('type', new Valid(LicenceKind)) type: z.infer<typeof LicenceKind>,
    @UploadedFile() file: Express.Multer.File | undefined, @Body(new Valid(LicenceForm)) body: z.infer<typeof LicenceForm>,
  ) {
    return this.owner.saveLicence(me.id, id, type, need(file), body);
  }

  @HttpCode(200)
  @Post(':id/submit')
  submit(@Me() me: SessionUser, @Param('id') id: string) { return this.owner.submit(me.id, id); }
}
