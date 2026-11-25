-- Checks that shared foods never carry a store's own barcode. Run after the migration is applied.
begin;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'rls-a@test.local');

do $$
begin
  -- A shared food with a manufacturer barcode is fine
  insert into public.foods (source, source_ref, name, barcode, kcal_per_100)
  values ('open_food_facts', '0036000291452', 'Zzqx shared', '0036000291452', 100);

  -- A shared food with a store code is not (EAN-13 2xx, UPC-A 2 and 4, EAN-8 2xx)
  begin
    insert into public.foods (source, source_ref, name, barcode, kcal_per_100)
    values ('open_food_facts', '2000000000008', 'Zzqx store', '2000000000008', 100);
    raise exception 'FAIL: shared food saved with an EAN-13 store code';
  exception when check_violation then null;
  end;
  begin
    insert into public.foods (source, source_ref, name, barcode, kcal_per_100)
    values ('open_food_facts', '0212345000006', 'Zzqx weighed', '0212345000006', 100);
    raise exception 'FAIL: shared food saved with a UPC-A number system 2 code';
  exception when check_violation then null;
  end;
  begin
    insert into public.foods (source, source_ref, name, barcode, kcal_per_100)
    values ('open_food_facts', '21234567', 'Zzqx short', '21234567', 100);
    raise exception 'FAIL: shared food saved with an EAN-8 store code';
  exception when check_violation then null;
  end;

  -- Your own food may carry a store code
  insert into public.foods (owner_id, source, name, barcode, kcal_per_100)
  values ('00000000-0000-0000-0000-00000000000a', 'label', 'Zzqx my deli cheese', '2000000000008', 380);

  raise notice 'PASS: store_barcodes';
end $$;

rollback;
