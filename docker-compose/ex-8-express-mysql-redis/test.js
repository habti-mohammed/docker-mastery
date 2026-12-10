const obj = Object.freeze({
  data: { count: 1 }
});
obj.data.count = 5;
console.log(obj.data.count);